import assert from "node:assert/strict";
import { execFile, fork, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { createServer } from "node:net";
import {
  createServer as createHttpServer,
  request as httpRequest,
} from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import bcrypt from "bcrypt";
import { OAuth2Client } from "google-auth-library";
import jwt from "jsonwebtoken";
import mysql from "mysql2/promise";
import { configureFixtureMfa, fixtureAdminLogin, fixtureGrant, fixtureOtp } from "./fixtures/admin-mfa.js";

const mysqld = process.env.EVA_AUTH_MYSQLD;
const skip = !mysqld && "Set EVA_AUTH_MYSQLD to run with disposable MySQL";
const host = "127.0.0.1";
const fetchLocal = globalThis.fetch;
const fixtureSecret = randomBytes(32).toString("hex");
const password = "Fixture password 2026!";
const unicode72 = "🪡".repeat(18);
const legacy = "🧵".repeat(20);
const database = "eva_auth_fixture";
const googleAudience = "fixture.apps.googleusercontent.com";
const googleFixtures = new Map();
const prefix = "eva:bcrypt:v1:";
const credentials = (label, mat_khau = password) => ({ email: label + "@example.test", mat_khau });
let base, temp, child, childExit, admin, pool, listener, origin, ownsMySQL, originalVerify;
let adminAccess, customerAccess, dropRefreshResponse = false;
const browserEnabled = process.env.EVA_SESSION_PLAYWRIGHT_MODULE && process.env.EVA_SESSION_CHROME;
let frontendPort;

before(async () => {
  if (!mysqld) return;
  const binary = await realpath(mysqld);
  base = await realpath(tmpdir());
  temp = await mkdtemp(join(base, "eva-auth-test-"));
  const datadir = join(temp, "mysql");
  await mkdir(datadir);
  const args = ["--no-defaults", "--datadir=" + datadir, "--innodb-buffer-pool-size=64M", "--innodb-redo-log-capacity=32M"];
  await promisify(execFile)(binary, [...args, "--initialize-insecure"], { windowsHide: true, timeout: 120000 });

  const available = createServer().listen(0, host);
  await once(available, "listening");
  const port = available.address().port;
  await new Promise(resolve => available.close(resolve));
  assert.notEqual(port, 3306);
  child = spawn(binary, [...args, "--port=" + port, "--bind-address=" + host, "--mysqlx=OFF", "--skip-log-bin",
    "--event-scheduler=OFF"], { windowsHide: true, stdio: "ignore" });
  childExit = once(child, "exit");
  for (let attempt = 0; attempt < 150; attempt++) {
    assert.equal(child.exitCode, null, "Disposable mysqld stopped during startup");
    try {
      admin = await mysql.createConnection({ host, port, user: "root", password: "", multipleStatements: true, connectTimeout: 500 });
      break;
    } catch (error) {
      if (!["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET"].includes(error.code)) throw error;
      await delay(200);
    }
  }
  assert.ok(admin, "Disposable mysqld did not start");
  const [[witness]] = await admin.query("SELECT @@port port, @@datadir dir");
  assert.equal(witness.port, port);
  assert.equal(await realpath(witness.dir), await realpath(datadir));
  ownsMySQL = true;
  await admin.query("CREATE DATABASE " + database + " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
  await admin.changeUser({ database });
  await admin.query(await readFile(new URL("fixtures/auth-accounts.sql", import.meta.url), "utf8"));
  await configureFixtureMfa(admin, database);

  const normalHash = await bcrypt.hash(password, 10);
  for (const [label, hash, role, state] of [
    ["admin", normalHash, "ADMIN", "ACTIVE"], ["customer", prefix + normalHash, "CUSTOMER", "ACTIVE"],
    ["locked", prefix + normalHash, "CUSTOMER", "LOCKED"], ["legacy", await bcrypt.hash(legacy, 10), "CUSTOMER", "ACTIVE"],
    ["legacy-change", await bcrypt.hash(legacy, 10), "CUSTOMER", "ACTIVE"],
    ...["rotation","expiry","rollback","revoke","switch","browser-a","browser-b","next-generation"]
      .map(label => [label,prefix+normalHash,"CUSTOMER","ACTIVE"]),
    ...["admin-deny", "admin-race", "admin-same", "admin-reset", "admin-recovery", "admin-rotate", "admin-rate", "admin-issue",
      "admin-audit", "admin-ui", "admin-profile"]
      .map(label => [label, normalHash, "ADMIN", "ACTIVE"]),
  ]) {
    const [account] = await admin.execute("INSERT INTO tai_khoan (email,mat_khau,vai_tro,trang_thai) VALUES (?,?,?,?)",
      [credentials(label).email, hash, role, state]);
    if (role === "CUSTOMER") await admin.execute("INSERT INTO khach_hang (ma_tk,ho_ten) VALUES (?,?)", [account.insertId, label]);
  }

  Object.assign(process.env, {
    NODE_ENV: "test", DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: "root", DB_PASSWORD: "",
    JWT_SECRET: fixtureSecret, GEMINI_API_KEY: "fixture-only",
    GOOGLE_LOGIN_ENABLED: "true", GOOGLE_CLIENT_ID: googleAudience,
    GHN_ENVIRONMENT: "STAGING", GHN_PRODUCTION_ENABLED: "false", GHN_PRODUCTION_WRITE_ENABLED: "false",
    SEPAY_ENABLED: "false", TRYON_ENABLED: "false", TRYON_LIVE_RUNTIME_ENABLED: "false",
    AUTH_TRUSTED_PROXIES: host + "/32", AUTH_RATE_GLOBAL_LIMIT: "240",
    AUTH_RATE_LOGIN_IP_LIMIT: "5", AUTH_RATE_LOGIN_PAIR_LIMIT: "2", AUTH_RATE_LOGIN_ACCOUNT_LIMIT: "4",
    AUTH_RATE_REGISTER_IP_LIMIT: "6", AUTH_RATE_REGISTER_PAIR_LIMIT: "3",
    AUTH_RATE_GOOGLE_IP_LIMIT: "4", AUTH_RATE_GOOGLE_PAIR_LIMIT: "2",
    AUTH_RATE_PASSWORD_IP_LIMIT: "8", AUTH_RATE_PASSWORD_PAIR_LIMIT: "2", AUTH_RATE_PASSWORD_ACCOUNT_LIMIT: "3",
  });
  if (browserEnabled) {
    const frontend = createServer().listen(0,host);
    await once(frontend,"listening");
    frontendPort=frontend.address().port;
    await new Promise(resolve=>frontend.close(resolve));
    process.env.CUSTOMER_SESSION_ORIGINS="http://localhost:5176,http://127.0.0.1:"+frontendPort;
  }
  globalThis.fetch = () => assert.fail("External fetch is disabled in this fixture");
  originalVerify = OAuth2Client.prototype.verifyIdToken;
  OAuth2Client.prototype.verifyIdToken = async ({ idToken, audience }) => {
    assert.equal(audience, googleAudience);
    const payload = googleFixtures.get(idToken);
    if (!payload) throw new Error("Synthetic provider rejection");
    return { getPayload: () => ({
      aud: googleAudience, iss: "https://accounts.google.com", email_verified: true,
      exp: Math.floor(Date.now() / 1000) + 600, ...payload,
    }) };
  };
  pool = (await import("../src/config/database.js")).default;
  const { default: app } = await import("../src/app.js");
  listener = createHttpServer((incoming,outgoing) => {
    if (dropRefreshResponse && incoming.url === "/api/auth/session/refresh") {
      dropRefreshResponse = false;
      const end = outgoing.end.bind(outgoing);
      outgoing.end = (...args) => outgoing.statusCode === 200 ? outgoing.destroy() : end(...args);
    }
    app(incoming,outgoing);
  }).listen(0,host);
  await once(listener, "listening");
  origin = "http://" + host + ":" + listener.address().port;
}, { timeout: 180000 });

after(async () => {
  globalThis.fetch = fetchLocal;
  if (originalVerify) OAuth2Client.prototype.verifyIdToken = originalVerify;
  if (listener) {
    listener.close();
    listener.closeAllConnections();
  }
  await pool?.end();
  if (ownsMySQL) await admin.query("SHUTDOWN").catch(() => {});
  else child?.kill();
  await admin?.end().catch(() => {});
  if (child) await childExit;
  if (temp) {
    const target = await realpath(temp);
    assert.equal(dirname(target), base);
    assert.ok(basename(target).startsWith("eva-auth-test-"));
    await rm(target, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
  }
}, { timeout: 30000 });

async function request(path, {
  body,
  raw,
  ip = "192.0.2.1",
  token,
  target = origin,
  method = body || raw ? "POST" : "GET",
  cookie,
  nonce,
  browserOrigin = "http://localhost:5176",
  marker = true,
  authority,
} = {}) {
  const headers = {
    "X-Forwarded-For": ip,
    ...(browserOrigin && { Origin: browserOrigin }),
    ...(marker && { "X-EVA-Session": "1" }),
    ...(cookie && { Cookie: cookie }),
    ...(nonce && { "X-EVA-Refresh-Nonce": nonce }),
    ...(authority && { Host: authority }),
    ...(body || raw ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: "Bearer " + token } : {}),
  };

  const payload = raw ?? (body && JSON.stringify(body));
  const url = new URL(target + "/api" + path);

  if (authority) {
    assert.equal(url.protocol, "http:");
    assert.equal(url.hostname, "127.0.0.1");

    return new Promise((resolve, reject) => {
      const req = httpRequest(
        url,
        { method, headers },
        res => {
          const chunks = [];

          res.on("data", chunk => chunks.push(chunk));
          res.on("error", reject);

          res.on("end", () => {
            try {
              const responseHeaders = new Headers();

              for (let i = 0; i < res.rawHeaders.length; i += 2) {
                responseHeaders.append(
                  res.rawHeaders[i],
                  res.rawHeaders[i + 1]
                );
              }

              const text = Buffer.concat(chunks).toString("utf8");
              const content = responseHeaders.get("content-type");

              resolve({
                status: res.statusCode,
                headers: responseHeaders,
                data: content?.includes("json")
                  ? JSON.parse(text)
                  : null,
              });
            } catch (error) {
              reject(error);
            }
          });
        }
      );

      req.on("error", reject);

      req.setTimeout(10000, () => {
        req.destroy(new Error("Fixture HTTP timeout"));
      });

      req.end(payload ?? undefined);
    });
  }

  const response = await fetchLocal(url, {
    method,
    headers,
    body: payload,
  });

  const content = response.headers.get("content-type");

  return {
    status: response.status,
    headers: response.headers,
    data: content?.includes("json")
      ? await response.json()
      : null,
  };
}

function login(body, ip) { return request("/auth/login", { body, ip }); }

function assertLimited(result) {
  assert.equal(result.status, 429);
  assert.equal(result.data.code, "AUTH_RATE_LIMITED");
  assert.match(result.headers.get("retry-after"), /^[1-9]\d*$/);
  assert.match(result.headers.get("access-control-expose-headers"), /Retry-After/i);
  assert.match(result.headers.get("cache-control"), /no-store/);
}

const postMfa = (path, challenge, code, options) => request("/auth/mfa/" + path, { body: { challenge, code }, ...options });
const fixturePost = (path, body, ip) => request(path, { body, ip });

async function fixtureId(label) {
  const [[row]] = await admin.execute("SELECT CAST(ma_tk AS CHAR) AS id FROM tai_khoan WHERE email=?", [credentials(label).email]);
  return row.id;
}

async function challengeFor(label, ip) {
  const result = await login(credentials(label), ip);
  assert.equal(result.status, 202, label);
  assert.equal(result.data.expiresIn, 180);
  assert.equal(Object.hasOwn(result.data, "token"), false);
  return result.data.challenge;
}

async function enrollFixture(label, ip) {
  const id = await fixtureId(label);
  const grant = await fixtureGrant("bootstrap", id);
  const challenge = await challengeFor(label, ip);
  const setup = await request("/auth/mfa/enroll/start", { body: { challenge, grant }, ip });
  assert.equal(setup.status, 200);
  assert.match(setup.data.qr.slice(0, 40), /^data:image\/png;base64,/);
  assert.equal((await request("/auth/mfa/enroll/start", { body: { challenge, grant }, ip })).status, 410);
  const confirmation = await postMfa("enroll/confirm", setup.data.challenge, await fixtureOtp(admin, setup.data.setupKey, -1), { ip });
  assert.equal(confirmation.status, 200);
  assert.equal(new Set(confirmation.data.recoveryCodes).size, 8);
  return { id, secret: setup.data.setupKey, recoveryCodes: confirmation.data.recoveryCodes };
}

async function startReplica(t, overrides = {}) {
  const worker = fork(fileURLToPath(new URL("fixtures/admin-mfa-worker.js", import.meta.url)), [join(temp, "mysql")],
    { env: { ...process.env, ...overrides }, stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true });
  const exited = once(worker, "exit");
  const stop = async () => {
    if (worker.connected) worker.send("stop");
    await exited;
  };
  t.after(stop);
  const ready = await Promise.race([once(worker, "message").then(([message]) => message), exited.then(() => null)]);
  assert.ok(ready?.port, "Isolated replica failed to start");
  return { target: "http://127.0.0.1:" + ready.port, worker, stop };
}

test("local Admin and Customer JWTs preserve role, signature and expiry checks", { skip }, async () => {
  const a = { data: await fixtureAdminLogin({ sql: admin, request: (path, body, ip) => request(path, { body, ip }),
    id: 1, ip: "192.0.2.2", password, prepare: false }) };
  const c = await login(credentials("customer"), "192.0.2.3");
  assert.equal(c.status, 200);
  adminAccess = a.data.token;
  customerAccess = c.data.token;
  for (const [result, role] of [[a, "ADMIN"], [c, "CUSTOMER"]]) {
    const signingKey = role === "ADMIN" ? Buffer.from(process.env.ADMIN_MFA_JWT_SECRET, "base64url") : fixtureSecret;
    const claims = jwt.verify(result.data.token, signingKey, { algorithms: ["HS256"] });
    assert.equal(claims.vai_tro, role);
    assert.equal(claims.exp - claims.iat, role === "ADMIN" ? 1800 : 900);
    const me = await request("/auth/me", { token: result.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.vai_tro, role);
    assert.equal(Object.hasOwn(me.data.user, "mat_khau"), false);
  }
  assert.equal((await request("/customers/stats", { token: a.data.token })).status, 200);
  assert.equal((await request("/customers/stats", { token: c.data.token })).status, 403);
  assert.equal((await request("/customers/stats")).status, 401);
  assert.equal((await request("/auth/me/password", { method: "PUT", body: {}, token: a.data.token })).status, 403);
  const { ma_tk, vai_tro } = jwt.decode(c.data.token);
  for (const token of [
    jwt.sign({ ma_tk, vai_tro }, "fixture-wrong-key"),
    jwt.sign({ ma_tk, vai_tro }, fixtureSecret, { expiresIn: -1 }),
    jwt.sign({ ma_tk, vai_tro: "ADMIN" }, fixtureSecret),
    "fixture-malformed-token",
  ]) assert.equal((await request("/auth/me", { token })).status, 401);
});

test("login failures use one 401 response and one cost-10 comparison", { skip }, async t => {
  const compare = bcrypt.compare;
  const costs = [];
  t.mock.method(bcrypt, "compare", async (plain, hash) => {
    costs.push(bcrypt.getRounds(hash));
    return compare(plain, hash);
  });
  const wrong = await login(credentials("customer", "Fixture wrong password"), "192.0.2.4");
  const absent = await login(credentials("absent"), "192.0.2.5");
  const locked = await login(credentials("locked"), "192.0.2.6");
  const long = await login(credentials("customer", unicode72 + "x"), "192.0.2.7");
  assert.deepEqual(costs, [10, 10, 10, 10]);
  assert.equal(wrong.status, 401);
  for (const result of [absent, locked, long]) {
    assert.equal(result.status, 401);
    assert.deepEqual(result.data, wrong.data);
  }
  const malformed = await request("/auth/login", { raw: '{"mat_khau":"fixture-private-login",', ip: "192.0.2.8" });
  assert.equal(malformed.status, 400);
  assert.doesNotMatch(JSON.stringify(malformed.data), /fixture-private-login|SyntaxError|stack/i);
  const oversized = await request("/auth/login", { body: { mat_khau: "x".repeat(16384) }, ip: "192.0.2.9" });
  assert.equal(oversized.status, 413);
});

test("pair normalization, per-IP quota and cross-IP throttling are independent", { skip }, async () => {
  for (const email of ["fixture@example.test", "  FÍXTURE@EXAMPLE.TEST "]) {
    assert.equal((await login({ email, mat_khau: password }, "198.51.100.10")).status, 401);
  }
  const pair = await login(credentials("fixture"), "198.51.100.10");
  assertLimited(pair);
  assert.doesNotMatch(JSON.stringify(pair.data), /fixture@example|mat_khau|token/i);
  for (let i = 0; i < 5; i++) {
    assert.equal((await login(credentials("ip-target-" + i), "198.51.100.11")).status, 401);
  }
  assertLimited(await login(credentials("ip-target-6"), "198.51.100.11"));

  const familiar = "198.51.100.21";
  const first = await login(credentials("legacy", legacy), familiar);
  assert.equal(first.status, 200);
  for (let i = 22; i <= 24; i++) {
    assert.equal((await login(credentials("legacy", "Fixture wrong password"), "198.51.100." + i)).status, 401);
  }
  assertLimited(await login(credentials("legacy", legacy), "198.51.100.25"));
  assert.equal((await login(credentials("legacy", legacy), familiar)).status, 200);
  assertLimited(await login(credentials("legacy", legacy), familiar));
});

test("register uses neutral 202 and identical bcrypt work for existing email or phone", { skip }, async t => {
  const hash = bcrypt.hash;
  const costs = [];
  t.mock.method(bcrypt, "hash", async (plain, cost) => {
    costs.push(cost);
    return hash(plain, cost);
  });
  const body = { ...credentials("unicode", unicode72), ho_ten: "Fixture Unicode", so_dien_thoai: "+10000000001" };
  const register = (value, ip = "198.51.100.31") => request("/auth/register", { body: value, ip });
  const created = await register(body);
  const duplicate = await register({ ...body, email: body.email.toUpperCase() });
  const phone = await register({ ...body, ...credentials("duplicate-phone") });
  assert.equal(created.status, 202);
  assert.equal(duplicate.status, 202);
  assert.equal(phone.status, 202);
  assert.deepEqual(created.data, duplicate.data);
  assert.deepEqual(created.data, phone.data);
  assert.deepEqual(costs, [10, 10, 10]);
  assert.equal((await register({ ...body, ...credentials("too-long", unicode72 + "a") })).status, 400);
  assert.equal((await register(body)).status, 202);
  assertLimited(await register(body));
  assert.equal((await login(credentials("unicode", unicode72), "198.51.100.32")).status, 200);
  assert.equal((await login(credentials("unicode", unicode72 + "a"), "198.51.100.32")).status, 401);
  assert.equal((await login(credentials("duplicate-phone"), "198.51.100.33")).status, 401);

  const race = { ...credentials("register-race"), ho_ten: "Fixture race" };
  const replies = await Promise.all([register(race, "198.51.100.34"), register(race, "198.51.100.35")]);
  assert.deepEqual(replies.map(reply => reply.status), [202, 202]);
  const [[{ count }]] = await admin.execute("SELECT COUNT(*) count FROM tai_khoan WHERE email=?", [race.email]);
  assert.equal(count, 1);
});

test("Google uses the verified subject and bounds rejected provider requests", { skip }, async () => {
  const google = (credential, ip = "203.0.113.1") => request("/auth/google", { body: { credential }, ip });
  const absent = await google("fixture.google.missing", "203.0.113.2");
  googleFixtures.set("fixture.google.first", { sub: "101", email: "fixture.oauth@gmail.com" });
  googleFixtures.set("fixture.google.second", { sub: "101", email: "fixture.oauth@gmail.com" });
  googleFixtures.set("fixture.google.third", { sub: "101", email: "fixture.oauth@gmail.com" });
  googleFixtures.set("fixture.google.conflict", { sub: "102", email: credentials("customer").email, hd: "example.test" });
  googleFixtures.set("fixture.google.unverified", { sub: "103", email: "fixture.oauth@gmail.com", email_verified: false });
  const conflict = await google("fixture.google.conflict", "203.0.113.3");
  assert.equal(absent.status, 401);
  assert.equal(conflict.status, 401);
  assert.deepEqual(absent.data, conflict.data);
  const unverified = await google("fixture.google.unverified", "203.0.113.3");
  assert.equal(unverified.status, 401);
  assert.deepEqual(absent.data, unverified.data);
  for (const credential of ["fixture.google.first", "fixture.google.second"]) {
    const result = await google(credential);
    assert.equal(result.status, 200);
    assert.equal(result.data.user.has_password, false);
  }
  assertLimited(await google("fixture.google.third"));
  for (let i = 0; i < 4; i++) assert.equal((await google("fixture.google.missing", "203.0.113.4")).status, 401);
  assertLimited(await google("fixture.google.missing", "203.0.113.4"));
  const googleOnly = await login({ email: "fixture.oauth@gmail.com", mat_khau: password }, "203.0.113.5");
  assert.equal(googleOnly.status, 401);
});

test("password update enforces identity quota, Unicode bytes and invalidates all signed and cookie sessions", { skip }, async () => {
  const loginResponse = await login(credentials("legacy-change", legacy), "203.0.113.20");
  assert.equal(loginResponse.status, 200);
  const token = loginResponse.data.token;
  const oldSession = jwt.sign({ ma_tk: loginResponse.data.user.ma_tk, vai_tro: "CUSTOMER" }, fixtureSecret, { expiresIn: "1h" });
  const second = await login(credentials("legacy-change",legacy),"203.0.113.25");
  assert.equal(second.status,200);
  assert.equal((await request("/auth/me", { token: oldSession })).status, 401);
  const change = (old, next, ip) => request("/auth/me/password", { token, ip, method: "PUT",
    body: { mat_khau_cu: old, mat_khau_moi: next, xac_nhan_mat_khau: next } });
  assert.equal((await change(legacy, unicode72 + "a", "203.0.113.21")).status, 400);
  assert.equal((await change("Fixture wrong password", unicode72, "203.0.113.21")).status, 400);
  assertLimited(await change(legacy, unicode72, "203.0.113.21"));
  assert.equal((await change(legacy, unicode72, "203.0.113.22")).status, 204);
  assert.equal((await request("/auth/me", { token })).status, 401);
  assert.equal((await request("/auth/me", { token:second.data.token })).status, 401);
  assert.equal((await refresh(cookieOf(second))).status,401);
  assert.equal((await request("/auth/me", { token: oldSession })).status, 401);
  assert.equal((await login(credentials("legacy-change", legacy), "203.0.113.23")).status, 401);
  const result = await login(credentials("legacy-change", unicode72), "203.0.113.24");
  assert.equal(result.status, 200);
  assert.equal((await request("/auth/me", { token: result.data.token })).status, 200);
});

test("migration 012 creates five InnoDB tables and keeps unenrolled Admin closed", { skip }, async () => {
  const [tables] = await admin.query(`SELECT TABLE_NAME name, ENGINE engine FROM information_schema.tables
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME LIKE 'admin_mfa_%' ORDER BY TABLE_NAME`);
  assert.deepEqual(tables.map(row => row.name), ["admin_mfa_audit", "admin_mfa_challenges", "admin_mfa_otp_uses",
    "admin_mfa_recovery_codes", "admin_mfa_state"]);
  assert.ok(tables.every(row => row.engine === "InnoDB"));
  const ip = "198.51.100.65";
  const challenge = await challengeFor("admin-deny", ip);
  assert.equal((await request("/auth/mfa/enroll/start", { body: { challenge, grant: "x".repeat(43) }, ip })).status, 401);
  assert.equal((await postMfa("verify", challenge, "000000", { ip })).status, 401);
  const legacyAdmin = jwt.sign({ ma_tk: await fixtureId("admin-deny"), vai_tro: "ADMIN" }, fixtureSecret, { expiresIn: 900 });
  const routes = [
    ["GET", "/products/admin"], ["GET", "/products/admin/1"], ["POST", "/products/quick-option"],
    ["PUT", "/products/1"], ["DELETE", "/products/1"], ["PATCH", "/products/1/restore"],
    ["POST", "/categories"], ["PUT", "/categories/1"], ["PATCH", "/categories/1/hide"], ["PATCH", "/categories/1/restore"],
    ...["clothing-rack", "banners", "vouchers"].flatMap(name => [
      ["GET", "/" + name + "/admin"], ["POST", "/" + name + "/admin"],
      ["PUT", "/" + name + "/admin/1"], ["DELETE", "/" + name + "/admin/1"],
      ...((name === "vouchers" ? ["status"] : ["visibility", "order"]).map(part => ["PATCH", "/" + name + "/admin/1/" + part])),
    ]),
    ["GET", "/store-settings/admin"], ["PUT", "/store-settings/admin"], ["GET", "/inventory"], ["GET", "/inventory/stats"],
    ["PATCH", "/inventory/1"], ["GET", "/dashboard/stats"], ["GET", "/customers"], ["GET", "/customers/1"],
    ["GET", "/customers/stats"], ["GET", "/orders"], ["GET", "/orders/stats"], ["GET", "/orders/1"],
    ["PATCH", "/orders/1/status"], ["POST", "/orders/1/shipments"], ["GET", "/orders/1/shipments"],
    ["GET", "/orders/1/shipments/1"], ["POST", "/orders/1/shipments/1/reconcile"], ["POST", "/orders/1/shipments/1/cancel"],
    ["GET", "/orders/1/shipments/1/cancel-attempts/1"], ["POST", "/orders/1/shipments/1/cancel-attempts/1/reconcile"],
    ["GET", "/admin/payments/sepay/transactions"], ["GET", "/admin/payments/sepay/review"], ["GET", "/admin/payments/sepay/transactions/1"],
  ];
  for (const [method, path] of routes) {
    for (const token of [undefined, challenge, legacyAdmin, customerAccess]) {
      const result = await request(path, { method, token });
      assert.equal(result.status, token === customerAccess ? 403 : 401, method + " " + path);
    }
  }
  assert.equal((await request("/auth/me", { token: challenge })).status, 401);
  assert.equal((await request("/customers/stats", { token: adminAccess })).status, 200);
});

test("two genuine instances reject reuse of one OTP across two challenges and across restart", { skip }, async t => {
  const { secret } = await enrollFixture("admin-race", "198.51.100.71");
  const first = await challengeFor("admin-race", "198.51.100.71");
  const second = await challengeFor("admin-race", "198.51.100.72");
  const replica = await startReplica(t);
  const code = await fixtureOtp(admin, secret);
  const replies = await Promise.all([
    postMfa("verify", first, code, { ip: "198.51.100.71" }),
    postMfa("verify", second, code, { target: replica.target, ip: "198.51.100.72" }),
  ]);
  assert.deepEqual(replies.map(reply => reply.status).sort(), [200, 401]);
  const winner = replies.find(reply => reply.status === 200);
  assert.equal((await request("/auth/me", { target: replica.target, token: winner.data.token })).status, 200);
  await replica.stop();
  const restarted = await startReplica(t);
  assert.equal((await request("/auth/me", { target: restarted.target, token: winner.data.token })).status, 200);
  assert.equal((await postMfa("verify", replies[0].status === 200 ? first : second, code, { target: restarted.target })).status, 410);
  assert.equal((await postMfa("verify", replies[0].status === 200 ? second : first, code, { target: restarted.target })).status, 401);
});

test("two requests against one challenge commit exactly one success", { skip }, async t => {
  const { secret } = await enrollFixture("admin-same", "198.51.100.81");
  const challenge = await challengeFor("admin-same", "198.51.100.82");
  const replica = await startReplica(t);
  const code = await fixtureOtp(admin, secret);
  const results = await Promise.all([postMfa("verify", challenge, code), postMfa("verify", challenge, code, { target: replica.target })]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 410]);
});

test("MFA validates purpose, time windows, attempt budgets, and expired storage", { skip }, async () => {
  const { id, secret } = await enrollFixture("admin-rate", "198.51.100.83");
  const first = await challengeFor("admin-rate", "198.51.100.83");
  const second = await challengeFor("admin-rate", "198.51.100.84");
  assert.equal((await postMfa("enroll/confirm", first, await fixtureOtp(admin, secret))).status, 401);
  const accepted = await Promise.all([-1, 0, 1].map(offset => fixtureOtp(admin, secret, offset)));
  const wrong = Array.from({ length: 10 }, (_, i) => String(i).padStart(6, "0")).find(candidate => !accepted.includes(candidate));
  for (let i = 1; i <= 5; i++) {
    const failure = await postMfa("verify", first, wrong);
    assert.equal(failure.status, i === 5 ? 410 : 401);
    assert.doesNotMatch(JSON.stringify(failure.data), /mat_khau|otp_mac|setupKey|token_hash/i);
  }
  for (let i = 1; i <= 5; i++) {
    const failure = await postMfa("verify", second, wrong);
    if (i === 5) assertLimited(failure);
    else assert.equal(failure.status, 401);
  }
  const third = await challengeFor("admin-rate", "198.51.100.85");
  assertLimited(await postMfa("verify", third, await fixtureOtp(admin, secret)));
  await admin.execute(`UPDATE admin_mfa_state SET failed_window_started_at=UTC_TIMESTAMP(6)-INTERVAL 11 MINUTE
    WHERE ma_tk=?`, [id]);
  assert.equal((await postMfa("verify", third, await fixtureOtp(admin, secret))).status, 200);
  await admin.execute(`UPDATE admin_mfa_challenges SET created_at=UTC_TIMESTAMP(6)-INTERVAL 10 MINUTE,
    expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 MINUTE WHERE ma_tk=?`, [id]);
  await admin.execute("UPDATE admin_mfa_otp_uses SET expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 SECOND WHERE ma_tk=?", [id]);
  const { cleanupAdminMfa } = await import("../src/services/admin-mfa.service.js");
  await cleanupAdminMfa();
  for (const table of ["admin_mfa_challenges", "admin_mfa_otp_uses"]) {
    const [[row]] = await admin.execute("SELECT COUNT(*) AS n FROM " + table + " WHERE ma_tk=?", [id]);
    assert.equal(row.n, 0);
  }
});

test("CLI reset requires an independent grant and revokes all prior MFA evidence", { skip }, async () => {
  const id = await fixtureId("admin-reset");
  const ip = "198.51.100.87";
  const previous = await fixtureAdminLogin({ sql: admin, request: fixturePost, id, password, ip, prepare: false });
  const { runOperator } = await import("../scripts/admin-mfa-operator.mjs");
  await assert.rejects(runOperator(["reset"], { isTTY: false }), /INTERACTIVE_OPERATOR_REQUIRED/);
  await assert.rejects(runOperator(["reset", "--account", id, "--database", "fixture-wrong",
    "--environment", "fixture", "--ticket", "fixture-ticket"], { isTTY: true }), /VERIFY_ACCOUNT/);
  assert.equal((await request("/auth/me", { token: previous.token })).status, 200);
  const stale = await challengeFor("admin-reset", "198.51.100.88");
  const grant = await fixtureGrant("reset", id);
  assert.equal((await request("/auth/me", { token: previous.token })).status, 401);
  assert.equal((await postMfa("verify", stale, await fixtureOtp(admin, previous.secret, 1))).status, 410);
  const fresh = await challengeFor("admin-reset", "198.51.100.89");
  assert.equal((await postMfa("recover", fresh, previous.recoveryCodes[0])).status, 401);
  const setup = await request("/auth/mfa/enroll/start", { body: { challenge: fresh, grant } });
  assert.equal(setup.status, 200);
  assert.equal((await postMfa("enroll/confirm", setup.data.challenge, await fixtureOtp(admin, setup.data.setupKey, -1))).status, 200);
  const [events] = await admin.execute(`SELECT event_type,actor_kind,approval_ref FROM admin_mfa_audit
    WHERE target_ma_tk=? AND event_type='RESET_GRANT'`, [id]);
  assert.deepEqual(events, [{ event_type: "RESET_GRANT", actor_kind: "OPERATOR", approval_ref: "fixture-ticket" }]);
});

test("recovery consumes one code across instances and requires a new verified factor", { skip }, async t => {
  const fixture = await enrollFixture("admin-recovery", "198.51.100.91");
  const first = await challengeFor("admin-recovery", "198.51.100.91");
  const second = await challengeFor("admin-recovery", "198.51.100.92");
  const replica = await startReplica(t);
  const code = fixture.recoveryCodes[0];
  const replies = await Promise.all([
    postMfa("recover", first, code), postMfa("recover", second, code, { target: replica.target }),
  ]);
  assert.deepEqual(replies.map(result => result.status).sort(), [200, 410]);
  const enrollment = replies.find(result => result.status === 200).data;
  assert.equal(enrollment.token, undefined);
  assert.equal((await request("/auth/me", { token: enrollment.challenge })).status, 401);
  const third = await challengeFor("admin-recovery", "198.51.100.93");
  assert.equal((await postMfa("recover", third, code)).status, 401);
  assert.equal((await postMfa("enroll/confirm", enrollment.challenge, await fixtureOtp(admin, enrollment.setupKey, -1))).status, 200);
  const [[{ count }]] = await admin.execute("SELECT COUNT(*) AS count FROM admin_mfa_recovery_codes WHERE ma_tk=?", [fixture.id]);
  assert.equal(count, 8);
});

test("device replacement and recovery-code regeneration revoke old Admin sessions", { skip }, async () => {
  const id = await fixtureId("admin-rotate");
  const previous = await fixtureAdminLogin({ sql: admin, request: fixturePost, id, password, ip: "198.51.100.95", prepare: false });
  const manage = { token: previous.token, ip: "198.51.100.95" };
  assert.equal((await request("/auth/mfa/manage/challenge", { ...manage, body: { action: "rotate", password: "wrong" } })).status, 401);
  const starter = await request("/auth/mfa/manage/challenge", { ...manage, body: { action: "rotate", password } });
  assert.equal(starter.status, 200);
  const rotation = await postMfa("manage/rotate", starter.data.challenge, await fixtureOtp(admin, previous.secret, 1), manage);
  assert.equal(rotation.status, 200);
  assert.equal((await request("/auth/me", { token: previous.token })).status, 200);
  const activated = await postMfa("enroll/confirm", rotation.data.challenge, await fixtureOtp(admin, rotation.data.setupKey, -1));
  assert.equal(activated.status, 200);
  assert.equal((await request("/auth/me", { token: previous.token })).status, 401);
  const loginProof = await challengeFor("admin-rotate", "198.51.100.96");
  const verified = await postMfa("verify", loginProof, await fixtureOtp(admin, rotation.data.setupKey));
  assert.equal(verified.status, 200);
  const newManage = { token: verified.data.token, ip: "198.51.100.96" };
  const regen = await request("/auth/mfa/manage/challenge", { ...newManage, body: { action: "recoveryCodes", password } });
  assert.equal(regen.status, 200);
  const codes = await postMfa("manage/recovery-codes", regen.data.challenge, await fixtureOtp(admin, rotation.data.setupKey, 1), newManage);
  assert.equal(codes.status, 200);
  assert.equal(codes.data.recoveryCodes.length, 8);
  assert.equal((await request("/auth/me", { token: verified.data.token })).status, 401);
  const newChallenge = await challengeFor("admin-rotate", "198.51.100.97");
  for (const code of [previous.recoveryCodes[0], activated.data.recoveryCodes[0]]) {
    assert.equal((await postMfa("recover", newChallenge, code)).status, 401);
  }
});

test("expired challenge, missing/wrong key and lost DB fail closed on an isolated replica", { skip }, async t => {
  const id = await fixtureId("admin-issue");
  const current = await fixtureAdminLogin({ sql: admin, request: fixturePost, id, password, ip: "198.51.100.98", prepare: false });
  const stale = await challengeFor("admin-issue", "198.51.100.99");
  const { digestChallenge } = await import("../src/services/admin-mfa-crypto.js");
  await admin.execute(`UPDATE admin_mfa_challenges SET created_at=UTC_TIMESTAMP(6)-INTERVAL 4 MINUTE,
    expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 MINUTE WHERE token_hash=?`, [digestChallenge(stale)]);
  assert.equal((await postMfa("verify", stale, await fixtureOtp(admin, current.secret, 1))).status, 410);
  const { readAdminMfaConfig } = await import("../src/config/admin-mfa.js");
  assert.throws(() => readAdminMfaConfig({ ...process.env, ADMIN_MFA_ENCRYPTION_KEYS: "" }), /ADMIN_MFA_ENCRYPTION_KEYS/);
  const missing = await startReplica(t, { ADMIN_MFA_ACTIVE_KEY_ID: "next",
    ADMIN_MFA_ENCRYPTION_KEYS: JSON.stringify({ next: randomBytes(32).toString("base64url") }) });
  assert.equal((await request("/auth/me", { target: missing.target, token: current.token })).status, 503);
  const wrong = await startReplica(t, { ADMIN_MFA_ENCRYPTION_KEYS:
    JSON.stringify({ "fixture-key": randomBytes(32).toString("base64url") }) });
  assert.equal((await request("/auth/me", { target: wrong.target, token: current.token })).status, 503);
  const replica = await startReplica(t);
  const ack = once(replica.worker, "message");
  replica.worker.send("db-down");
  assert.deepEqual((await ack)[0], { disconnected: true });
  assert.equal((await request("/auth/me", { target: replica.target, token: current.token })).status, 503);
});

test("Google mock rejects both an existing Admin email and a linked Admin identity", { skip }, async () => {
  const id = await fixtureId("admin-deny");
  const email = credentials("admin-deny").email;
  googleFixtures.set("fixture.google.adminemail", { sub: "9991", email, hd: "example.test" });
  googleFixtures.set("fixture.google.adminlink", { sub: "9992", email, hd: "example.test" });
  await admin.execute("INSERT INTO tai_khoan_mang_xa_hoi VALUES (?,'GOOGLE','9992')", [id]);
  for (const [i, value] of ["fixture.google.adminemail", "fixture.google.adminlink"].entries()) {
    const result = await request("/auth/google", { body: { credential: value }, ip: "203.0.113." + (80 + i) });
    assert.equal(result.status, 401);
    assert.equal(result.data.token, undefined);
  }
});

test("TOTP tolerance and an audit write failure preserve the single-commit invariant", { skip }, async () => {
  const { findTotpStep } = await import("../src/services/admin-mfa-crypto.js");
  // Public RFC 6238 SHA-1 test seed and the six-digit truncation of its step-1 result.
  const rfcSeed = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  for (const epoch of [29, 59, 89]) assert.equal(await findTotpStep(rfcSeed, "287082", epoch), 1);
  assert.equal(await findTotpStep(rfcSeed, "287082", 119), null);
  const ip = "198.51.100.105";
  const { id, secret } = await enrollFixture("admin-audit", ip);
  const challenge = await challengeFor("admin-audit", ip);
  const code = await fixtureOtp(admin, secret);
  assert.match(id, /^[0-9]+$/);
  await admin.query(`CREATE TRIGGER fixture_audit_failure BEFORE INSERT ON admin_mfa_audit
    FOR EACH ROW BEGIN IF NEW.target_ma_tk=${id} AND NEW.event_type='LOGIN_TOTP' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture-audit-unavailable'; END IF; END`);
  try {
    const failed = await postMfa("verify", challenge, code, { ip });
    assert.equal(failed.status, 503);
    assert.equal(failed.data.token, undefined);
    assert.doesNotMatch(JSON.stringify(failed.data), /fixture-audit-unavailable/);
  } finally { await admin.query("DROP TRIGGER fixture_audit_failure"); }
  assert.equal((await postMfa("verify", challenge, code, { ip })).status, 200);
  assert.equal((await postMfa("verify", challenge, code, { ip })).status, 410);
});

test("Admin JWT claims, account changes and ciphertext swaps cannot authorize a session", { skip }, async () => {
  const id = await fixtureId("admin-profile");
  const ip = "198.51.100.110";
  const { token, secret } = await fixtureAdminLogin({ sql: admin, request: fixturePost, id, password, ip, prepare: false });
  const payload = jwt.decode(token);
  const signingKey = Buffer.from(process.env.ADMIN_MFA_JWT_SECRET, "base64url");
  for (const override of [{ iss: "fixture-other" }, { aud: "customer-api" }, { amr: ["pwd"] },
    { token_use: "challenge" }, { mfa_version: "999999" }, { exp: payload.iat - 1 }]) {
    const rejected = jwt.sign({ ...payload, ...override }, signingKey, { algorithm: "HS256" });
    assert.equal((await request("/auth/me", { token: rejected })).status, 401);
  }
  const [[original]] = await admin.execute("SELECT secret_ciphertext,secret_iv,secret_tag FROM admin_mfa_state WHERE ma_tk=?", [id]);
  await admin.execute(`UPDATE admin_mfa_state a JOIN admin_mfa_state b ON b.ma_tk=1
    SET a.secret_ciphertext=b.secret_ciphertext,a.secret_iv=b.secret_iv,a.secret_tag=b.secret_tag WHERE a.ma_tk=?`, [id]);
  assert.equal((await request("/auth/me", { token })).status, 503);
  await admin.execute("UPDATE admin_mfa_state SET secret_ciphertext=?,secret_iv=?,secret_tag=? WHERE ma_tk=?",
    [original.secret_ciphertext, original.secret_iv, original.secret_tag, id]);
  assert.equal((await request("/auth/me", { token })).status, 200);
  const loginProof = await challengeFor("admin-profile", "198.51.100.111");
  await admin.execute("UPDATE tai_khoan SET mat_khau=? WHERE ma_tk=?", [await bcrypt.hash("Changed fixture password", 10), id]);
  assert.equal((await request("/auth/me", { token })).status, 401);
  assert.equal((await postMfa("verify", loginProof, await fixtureOtp(admin, secret, 1))).status, 410);
});

test("browser Admin bootstrap, OTP, recovery, rotation and responsive screenshots", {
  skip: skip || (!process.env.EVA_MFA_PLAYWRIGHT_MODULE || !process.env.EVA_MFA_CHROME_PATH) && "Set the Playwright module and Chrome paths",
  timeout: 120000,
}, async () => {
  const { verifyMfaBrowser } = await import("./fixtures/admin-mfa-browser.js");
  await verifyMfaBrowser({ apiOrigin: origin, admin, password, id: await fixtureId("admin-ui") });
});

const cookieOf = response => response.headers.getSetCookie()[0]?.split(";")[0];
const attemptNonce = () => randomBytes(32).toString("base64url");
const refresh = (cookie, nonce = attemptNonce(), options = {}) => request("/auth/session/refresh", {
  method:"POST",cookie,nonce,ip:"203.0.113.143",...options,
});
const customerLogin = (label, ip = "203.0.113.144") => login(credentials(label),ip);
const asBinarySid = result => Buffer.from(result.data.sessionId,"hex");

test("migration 015, scoped cookie, CSRF, signed claims and legacy cutover", { skip }, async () => {
  const [tables] = await admin.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('auth_sessions','auth_refresh_tokens') ORDER BY TABLE_NAME");
  assert.deepEqual(tables.map(row=>row.name),["auth_refresh_tokens","auth_sessions"]);
  const result=await customerLogin("browser-a");
  assert.equal(result.status,200);
  const setCookie=result.headers.get("set-cookie");
  assert.match(setCookie,/^eva_refresh_local=[\w-]{43};/);
  assert.match(setCookie,/HttpOnly/);
  assert.match(setCookie,/SameSite=Strict/);
  assert.match(setCookie,/Path=\/api\/auth/);
  assert.doesNotMatch(JSON.stringify(result.data),new RegExp(cookieOf(result).split("=")[1]));
  assert.equal(result.headers.get("access-control-allow-credentials"),"true");
  const claims=jwt.decode(result.data.token);
  for (const [patch,key,algorithm] of [
    [{iss:"other"},fixtureSecret,"HS256"],[{aud:"other"},fixtureSecret,"HS256"],
    [{},fixtureSecret,"HS384"],[{exp:claims.iat-1},fixtureSecret,"HS256"],[{},"wrong","HS256"],
    [{sid:undefined},fixtureSecret,"HS256"],
  ]) {
    const body={...claims,...patch}; if (!body.sid) delete body.sid;
    assert.equal((await request("/auth/me",{token:jwt.sign(body,key,{algorithm})})).status,401);
  }
  assert.equal((await request("/auth/me",{token:cookieOf(result).split("=")[1]})).status,401);
  for (const options of [{browserOrigin:"http://invalid.example"}, {browserOrigin:null}, {marker:false}]) {
    const rejected=await refresh(cookieOf(result),attemptNonce(),options);
    assert.equal(rejected.status,403);
    if (options.marker !== false) assert.equal(rejected.headers.get("access-control-allow-credentials"),null);
    assert.equal(cookieOf(rejected),undefined);
  }
  assert.equal((await request("/auth/session/refresh",{cookie:cookieOf(result)})).status,404);
});

test("production cookie profile is host-only, secure and scoped to the configured same site", { skip }, async t => {
  const replica=await startReplica(t,{NODE_ENV:"production",CUSTOMER_SESSION_SITE:"eva.example.test",
    CUSTOMER_SESSION_API_ORIGIN:"https://api.eva.example.test",CUSTOMER_SESSION_ORIGINS:"https://shop.eva.example.test",GEMINI_API_KEY:"fixture-production-only"});
  const options={body:credentials("browser-b"),target:replica.target,authority:"api.eva.example.test",
    browserOrigin:"https://shop.eva.example.test",ip:"203.0.113.147"};
  const rejected=await request("/auth/login",{...options,browserOrigin:"https://unlisted.eva.example.test"});
  assert.equal(rejected.status,403);
    const wrongHost = await request("/auth/login", {
    ...options,
    authority: "unlisted.eva.example.test",
  });

  assert.equal(wrongHost.status, 403);
  assert.equal(wrongHost.data.code, "SESSION_ORIGIN");
  assert.equal(cookieOf(wrongHost), undefined);
  const accepted=await request("/auth/login",options);
  assert.equal(accepted.status,200);
  const header=accepted.headers.get("set-cookie");
  assert.match(header,/^__Host-eva-refresh=/);
  assert.match(header,/; Path=\/(?:;|$)/);
  assert.match(header,/; Secure(?:;|$)/);
  assert.match(header,/; HttpOnly(?:;|$)/);
  assert.doesNotMatch(header,/; Domain=/i);
  assert.equal(accepted.headers.get("access-control-allow-origin"),options.browserOrigin);
});

test("durable rotation across two instances, exact retry after lost reply, and old-token reuse", { skip }, async t => {
  const initial=await customerLogin("rotation","203.0.113.148");
  assert.equal(initial.status,200);
  const first=cookieOf(initial), nonce=attemptNonce(), replica=await startReplica(t);
  dropRefreshResponse=true;
  await assert.rejects(()=>refresh(first,nonce));
  const replies=await Promise.all([refresh(first,nonce),refresh(first,nonce,{target:replica.target})]);
  for(const reply of replies) assert.equal(reply.status,200);
  const second=cookieOf(replies[0]);
  assert.notEqual(second,first);
  assert.equal(cookieOf(replies[1]),second);
  assert.equal(cookieOf(await refresh(second,nonce)),second);
  const race=await refresh(first,attemptNonce(),{target:replica.target});
  assert.equal(race.status,409);
  assert.equal(cookieOf(race),undefined);
  await replica.stop();
  const restarted=await startReplica(t);
  const third=await refresh(second,attemptNonce(),{target:restarted.target});
  assert.equal(third.status,200);
  assert.equal(third.data.sessionId,initial.data.sessionId);
  assert.equal((await refresh(first,nonce)).status,409);
  await admin.execute("UPDATE auth_refresh_tokens SET used_at=UTC_TIMESTAMP(6)-INTERVAL 90 SECOND WHERE session_id=? AND generation=0",[asBinarySid(initial)]);
  assert.equal((await refresh(first)).status,401);
  assert.equal((await request("/auth/me",{token:third.data.token,target:restarted.target})).status,401);
  assert.equal((await refresh(cookieOf(third))).status,401);
});

test("different-tab rotation contention leaves one winner and expired sessions cannot refresh", { skip }, async t => {
  const initial=await customerLogin("expiry","203.0.113.149"), replica=await startReplica(t);
  const start=cookieOf(initial);
  const results=await Promise.all([refresh(start),refresh(start,attemptNonce(),{target:replica.target})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const next=results.find(r=>r.status===200);
  await admin.execute("UPDATE auth_sessions SET expires_at=UTC_TIMESTAMP(6)-INTERVAL 1 SECOND WHERE session_id=?",[asBinarySid(initial)]);
  assert.equal((await request("/auth/me",{token:next.data.token})).status,401);
  assert.equal((await refresh(cookieOf(next))).status,401);
});

test("refresh creation failures roll back token consumption, and logout invalidates both credentials", { skip }, async () => {
  const initial=await customerLogin("rollback","203.0.113.150");
  await admin.query("CREATE TRIGGER fixture_refresh_failure BEFORE INSERT ON auth_refresh_tokens FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture-write-refused'");
  const nonce=attemptNonce();
  try {
    const failed=await refresh(cookieOf(initial),nonce);
    assert.equal(failed.status,503);
    assert.doesNotMatch(JSON.stringify(failed.data),/fixture-write-refused/);
    assert.equal(cookieOf(failed),undefined);
    const [[state]]=await admin.execute("SELECT generation,used_at FROM auth_refresh_tokens WHERE session_id=?",[asBinarySid(initial)]);
    assert.deepEqual(state,{generation:0,used_at:null});
  } finally { await admin.query("DROP TRIGGER fixture_refresh_failure"); }
  const next=await refresh(cookieOf(initial),nonce);
  assert.equal(next.status,200);
  const logout=await request("/auth/session/logout",{method:"POST",cookie:cookieOf(next),token:next.data.token});
  assert.equal(logout.status,204);
  assert.match(logout.headers.get("set-cookie"),/eva_refresh_local=;.*Path=\/api\/auth.*HttpOnly.*SameSite=Strict/);
  assert.equal((await refresh(cookieOf(next))).status,401);
  assert.equal((await request("/auth/me",{token:next.data.token})).status,401);
});

test("account lock and role changes fence old Customer access and refresh even after restore", { skip }, async () => {
  const result=await customerLogin("revoke","203.0.113.151");
  const id=await fixtureId("revoke");
  await admin.execute("UPDATE tai_khoan SET trang_thai='LOCKED' WHERE ma_tk=?",[id]);
  assert.equal((await request("/auth/me",{token:result.data.token})).status,401);
  assert.equal((await refresh(cookieOf(result))).status,401);
  assert.equal((await customerLogin("revoke","203.0.113.151")).status,401);
  await admin.execute("UPDATE tai_khoan SET trang_thai='ACTIVE' WHERE ma_tk=?",[id]);
  assert.equal((await refresh(cookieOf(result))).status,401);
  const again=await customerLogin("revoke","203.0.113.152");
  await admin.execute("UPDATE tai_khoan SET vai_tro='ADMIN' WHERE ma_tk=?",[id]);
  assert.equal((await request("/customers/stats",{token:again.data.token})).status,401);
  assert.equal((await login(credentials("revoke"),"203.0.113.153")).status,202);
  await admin.execute("UPDATE tai_khoan SET vai_tro='CUSTOMER' WHERE ma_tk=?",[id]);
  assert.equal((await refresh(cookieOf(again))).status,401);
});

test("switch revokes the previous browser session and Admin logout remains separate", { skip }, async () => {
  const a=await customerLogin("switch","203.0.113.154");
  const b=await request("/auth/login",{body:credentials("next-generation"),cookie:cookieOf(a),ip:"203.0.113.155"});
  assert.equal(b.status,200);
  assert.equal((await request("/auth/me",{token:a.data.token})).status,401);
  assert.equal((await refresh(cookieOf(a))).status,401);
  assert.equal((await request("/auth/session/admin-logout",{method:"POST",token:b.data.token})).status,403);
  assert.equal((await request("/auth/me",{token:b.data.token})).status,200);
  assert.equal((await refresh("eva_refresh_local="+adminAccess)).status,401);
  const adminToken=adminAccess;
  assert.equal((await request("/auth/session/admin-logout",{method:"POST",token:adminToken})).status,204);
  assert.equal((await request("/auth/me",{token:adminToken})).status,401);
  assert.equal((await request("/auth/me",{token:b.data.token})).status,200);
});

test("browser cookie reload, single-flight, cross-tab logout, and account isolation", {
  skip: skip || (!browserEnabled && "Set EVA_SESSION_PLAYWRIGHT_MODULE and EVA_SESSION_CHROME"),
  timeout: 90000,
}, async () => {
  const { verifyCustomerBrowser } = await import("./fixtures/customer-session-browser.js");
  await verifyCustomerBrowser({frontendPort,apiOrigin:origin,admin,password,playwright:process.env.EVA_SESSION_PLAYWRIGHT_MODULE,chrome:process.env.EVA_SESSION_CHROME});
});

import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import bcrypt from "bcrypt";
import { OAuth2Client } from "google-auth-library";
import jwt from "jsonwebtoken";
import mysql from "mysql2/promise";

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

  const normalHash = await bcrypt.hash(password, 10);
  for (const [label, hash, role, state] of [
    ["admin", normalHash, "ADMIN", "ACTIVE"], ["customer", prefix + normalHash, "CUSTOMER", "ACTIVE"],
    ["locked", prefix + normalHash, "CUSTOMER", "LOCKED"], ["legacy", await bcrypt.hash(legacy, 10), "CUSTOMER", "ACTIVE"],
    ["legacy-change", await bcrypt.hash(legacy, 10), "CUSTOMER", "ACTIVE"],
  ]) {
    const [account] = await admin.execute("INSERT INTO tai_khoan (email,mat_khau,vai_tro,trang_thai) VALUES (?,?,?,?)",
      [credentials(label).email, hash, role, state]);
    if (role === "CUSTOMER") await admin.execute("INSERT INTO khach_hang (ma_tk,ho_ten) VALUES (?,?)", [account.insertId, label]);
  }

  Object.assign(process.env, {
    NODE_ENV: "test", DB_HOST: host, DB_PORT: String(port), DB_NAME: database, DB_USER: "root", DB_PASSWORD: "",
    JWT_SECRET: fixtureSecret, JWT_EXPIRES_IN: "7d", GEMINI_API_KEY: "fixture-only",
    GOOGLE_LOGIN_ENABLED: "true", GOOGLE_CLIENT_ID: googleAudience,
    GHN_ENVIRONMENT: "STAGING", GHN_PRODUCTION_ENABLED: "false", GHN_PRODUCTION_WRITE_ENABLED: "false",
    SEPAY_ENABLED: "false", TRYON_ENABLED: "false", TRYON_LIVE_RUNTIME_ENABLED: "false",
    AUTH_TRUSTED_PROXIES: host + "/32", AUTH_RATE_GLOBAL_LIMIT: "240",
    AUTH_RATE_LOGIN_IP_LIMIT: "5", AUTH_RATE_LOGIN_PAIR_LIMIT: "2", AUTH_RATE_LOGIN_ACCOUNT_LIMIT: "4",
    AUTH_RATE_REGISTER_IP_LIMIT: "6", AUTH_RATE_REGISTER_PAIR_LIMIT: "3",
    AUTH_RATE_GOOGLE_IP_LIMIT: "4", AUTH_RATE_GOOGLE_PAIR_LIMIT: "2",
    AUTH_RATE_PASSWORD_IP_LIMIT: "8", AUTH_RATE_PASSWORD_PAIR_LIMIT: "2", AUTH_RATE_PASSWORD_ACCOUNT_LIMIT: "3",
  });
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
  listener = app.listen(0, host);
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

async function request(path, { body, raw, ip = "192.0.2.1", token, method = body || raw ? "POST" : "GET" } = {}) {
  const response = await fetchLocal(origin + "/api" + path, {
    method, headers: {
      "X-Forwarded-For": ip, Origin: "http://localhost:5176",
      ...(body || raw ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: raw ?? (body && JSON.stringify(body)),
  });
  const content = response.headers.get("content-type");
  return { status: response.status, headers: response.headers, data: content?.includes("json") ? await response.json() : null };
}

function login(body, ip) { return request("/auth/login", { body, ip }); }

function assertLimited(result) {
  assert.equal(result.status, 429);
  assert.equal(result.data.code, "AUTH_RATE_LIMITED");
  assert.match(result.headers.get("retry-after"), /^[1-9]\d*$/);
  assert.match(result.headers.get("access-control-expose-headers"), /Retry-After/i);
  assert.match(result.headers.get("cache-control"), /no-store/);
}

test("local Admin and Customer JWTs preserve role, signature and expiry checks", { skip }, async () => {
  const a = await login(credentials("admin"), "192.0.2.2");
  const c = await login(credentials("customer"), "192.0.2.3");
  assert.equal(a.status, 200);
  assert.equal(c.status, 200);
  for (const [result, role] of [[a, "ADMIN"], [c, "CUSTOMER"]]) {
    const claims = jwt.verify(result.data.token, fixtureSecret, { algorithms: ["HS256"] });
    assert.equal(claims.vai_tro, role);
    assert.equal(claims.exp - claims.iat, 604800);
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

test("password update enforces identity quota, Unicode bytes and legacy session revocation", { skip }, async () => {
  const loginResponse = await login(credentials("legacy-change", legacy), "203.0.113.20");
  assert.equal(loginResponse.status, 200);
  const token = loginResponse.data.token;
  const oldSession = jwt.sign({ ma_tk: loginResponse.data.user.ma_tk, vai_tro: "CUSTOMER" }, fixtureSecret, { expiresIn: "1h" });
  assert.equal((await request("/auth/me", { token: oldSession })).status, 200);
  const change = (old, next, ip) => request("/auth/me/password", { token, ip, method: "PUT",
    body: { mat_khau_cu: old, mat_khau_moi: next, xac_nhan_mat_khau: next } });
  assert.equal((await change(legacy, unicode72 + "a", "203.0.113.21")).status, 400);
  assert.equal((await change("Fixture wrong password", unicode72, "203.0.113.21")).status, 400);
  assertLimited(await change(legacy, unicode72, "203.0.113.21"));
  assert.equal((await change(legacy, unicode72, "203.0.113.22")).status, 204);
  assert.equal((await request("/auth/me", { token })).status, 401);
  assert.equal((await request("/auth/me", { token: oldSession })).status, 401);
  assert.equal((await login(credentials("legacy-change", legacy), "203.0.113.23")).status, 401);
  const result = await login(credentials("legacy-change", unicode72), "203.0.113.24");
  assert.equal(result.status, 200);
  assert.equal((await request("/auth/me", { token: result.data.token })).status, 200);
});

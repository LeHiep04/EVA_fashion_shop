import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import mysql from "mysql2/promise";
import sharp from "sharp";
import { inferTryOnCategory } from "../../client/src/utils/tryOnCategory.ts";
import { normalizeTryOnImage } from "../src/middlewares/tryon-upload.middleware.js";
import { configureFixtureMfa, fixtureAdminLogin, fixtureMfaRequest } from "./fixtures/admin-mfa.js";

const mysqld = process.env.EVA_TRYON_MYSQLD;
const localFetch = globalThis.fetch;
const host = "127.0.0.1";
const model = "fal-ai/fashn/tryon/v1.6";
const secret = randomBytes(32);
const base = { productId: "1", consentAccepted: "true", consentVersion: "fixture-1" };
const full = { ...base, variantId: "2", productImageId: "1", category: "tops", garmentPhotoType: "flat-lay" };
const image = await fixtureImage("red");
const otherImage = await fixtureImage("blue");
const schema = "eva_tryon_" + randomBytes(16).toString("hex");
const marker = randomBytes(16).toString("hex");
const submissions = [];
const tokens = new Map();
let tempBase, root, child, exited, admin, pool, http, app, createRuntime, origin;
let loseReceipt = false;
let ownsDatabase = false;

function fixtureImage(background) {
  return sharp({ create: { width: 16, height: 16, channels: 3, background } }).jpeg().toBuffer();
}

function requestKey() {
  const time = Date.now().toString(16).padStart(12, "0");
  const random = randomBytes(9).toString("hex");
  return `${time.slice(0, 8)}-${time.slice(8)}-7${random.slice(0, 3)}-8${random.slice(3, 6)}-${random.slice(6)}`;
}

async function loadSql(binary, port, file) {
  const sql = await readFile(file);
  const client = spawn(binary, ["--no-defaults", "--protocol=TCP", "--host=" + host, "--port=" + port,
    "--user=root", "--skip-password", "--default-character-set=utf8mb4", schema],
  { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] });
  let errors = "";
  client.stderr.setEncoding("utf8").on("data", chunk => { errors += chunk; });
  client.stdin.on("error", () => {});
  client.stdin.end(sql);
  const [code] = await once(client, "close");
  assert.equal(code, 0, errors);
}

before(async () => {
  if (!mysqld) return;
  const binary = await realpath(resolve(mysqld));
  tempBase = await realpath(tmpdir());
  root = await mkdtemp(join(tempBase, "eva-tryon-test-"));
  const datadir = join(root, "mysql");
  await mkdir(datadir);
  const args = ["--no-defaults", `--datadir=${datadir}`, "--innodb-buffer-pool-size=64M",
    "--innodb-redo-log-capacity=32M"];
  await promisify(execFile)(binary, [...args, "--initialize-insecure"], { windowsHide: true, timeout: 60000 });
  const listener = createServer().listen(0, host);
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise(resolveClose => listener.close(resolveClose));
  assert.notEqual(port, 3306);
  child = spawn(binary, [...args, `--port=${port}`, `--bind-address=${host}`, "--mysqlx=OFF", "--skip-log-bin",
    "--event-scheduler=OFF", "--default-time-zone=+00:00"], { windowsHide: true, stdio: "ignore" });
  exited = once(child, "exit");
  for (let attempt = 0; attempt < 80; attempt++) {
    assert.equal(child.exitCode, null, "Isolated mysqld stopped during startup");
    try {
      admin = await mysql.createConnection({ host, port, user: "root", password: "", connectTimeout: 500 });
      break;
    } catch (error) {
      if (!["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET"].includes(error.code)) throw error;
      await delay(150);
    }
  }
  assert.ok(admin, "Isolated mysqld did not start");
  const [[identity]] = await admin.query("SELECT @@server_uuid uuid, @@port port, @@datadir dir");
  assert.equal(identity.port, port);
  assert.equal(await realpath(identity.dir), await realpath(datadir));
  ownsDatabase = true;
  await admin.query(`CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.query(`CREATE DATABASE ${schema}_guard`);
  await admin.query(`CREATE TABLE ${schema}_guard.identity (token BINARY(16))`);
  await admin.execute(`INSERT INTO ${schema}_guard.identity VALUES (UNHEX(?))`, [marker]);
  const cli = join(dirname(binary), process.platform === "win32" ? "mysql.exe" : "mysql");
  await loadSql(cli, port, new URL("fixtures/tryon-catalog.sql", import.meta.url));
  await loadSql(cli, port, new URL("../migrations/011_create_virtual_tryon_tables.sql", import.meta.url));
  await admin.query("USE " + schema);
  for (let id = 1; id <= 25; id++) {
    await admin.execute("INSERT INTO tai_khoan (ma_tk) VALUES (?)", [id]);
    await admin.execute("INSERT INTO khach_hang (ma_kh,ma_tk) VALUES (?, ?)", [id, id]);
  }
  await admin.query("INSERT INTO tai_khoan (ma_tk, email, vai_tro) VALUES (99, 'admin@example.invalid', 'ADMIN')");
  await configureFixtureMfa(admin, schema);

  Object.assign(process.env, {
    NODE_ENV: "test", DB_HOST: host, DB_PORT: String(port), DB_NAME: schema, DB_USER: "root", DB_PASSWORD: "",
    JWT_SECRET: randomBytes(32).toString("hex"), TRYON_ENABLED: "true", TRYON_PROVIDER_MODE: "mock",
    TRYON_LIVE_RUNTIME_ENABLED: "false", TRYON_MODEL_ID: model, TRYON_CONSENT_VERSION: base.consentVersion,
    TRYON_DAILY_CUSTOMER_LIMIT: "3", TRYON_DAILY_GLOBAL_LIMIT: "20", TRYON_CUSTOMER_CONCURRENCY: "1",
    TRYON_GLOBAL_CONCURRENCY: "2", TRYON_RESULT_RETENTION_DAYS: "30", TRYON_FINGERPRINT_SECRET: secret.toString("hex"),
    GEMINI_API_KEY: "test-only",
  });
  delete process.env.FAL_KEY;
  globalThis.fetch = () => assert.fail("External fetch is disabled for this test");
  pool = (await import("../src/config/database.js")).default;
  const { issueAuthToken } = await import("../src/services/auth-session.js");
  const [accounts] = await admin.query("SELECT * FROM tai_khoan");
  for (const account of accounts.filter(value => value.vai_tro === "CUSTOMER")) tokens.set(account.ma_tk, issueAuthToken(account));
  const { createIsolatedTryOnRuntime } = await import("../src/services/tryon-runtime.js");
  const { createPrivateTryOnStorage } = await import("../src/services/tryon-storage.js");
  const { createFalTryOnProvider } = await import("../src/services/tryon-fal.js");
  const catalog = join(root, "catalog");
  await mkdir(catalog);
  await writeFile(join(catalog, "fixture.jpg"), image);
  const storage = await createPrivateTryOnStorage(join(root, "private"), { boundary: root, publicRoots: [catalog] });
  const provider = createFalTryOnProvider({
    credential: "test-only",
    async transport(target, init) {
      const url = new URL(target);
      assert.equal(url.origin, "https://queue.fal.run");
      assert.equal(init.redirect, "error");
      if (init.method === "POST") {
        assert.equal(url.pathname, "/" + model);
        submissions.push(JSON.parse(init.body));
        if (loseReceipt) throw Error("Synthetic lost receipt");
        return Response.json({ request_id: "fixture-" + submissions.length });
      }
      if (url.pathname.endsWith("/status")) return Response.json({ status: "COMPLETED" });
      return Response.json({ images: [{ url: "https://cdn.fashn.ai/fixture.jpg" }] });
    },
    async getOutput(url, hosts) {
      assert.ok(hosts.has(new URL(url).hostname));
      return { buffer: Buffer.from(image), mimetype: "image/jpeg" };
    },
  });
  const witness = { uuid: identity.uuid, port, datadir, marker };
  createRuntime = () => createIsolatedTryOnRuntime({ provider, storage, roots: { catalog }, witness, pool });
  app = (await import("../src/app.js")).default;
  app.locals.tryOnRuntime = await createRuntime();
  http = app.listen(0, host);
  await once(http, "listening");
  origin = "http://" + host + ":" + http.address().port;
  const session = await fixtureAdminLogin({ sql: admin, id: 99, request: fixtureMfaRequest(origin, localFetch) });
  tokens.set(99, session.token);
}, { timeout: 90000 });

after(async () => {
  globalThis.fetch = localFetch;
  try {
    if (http) await new Promise(resolveClose => http.close(resolveClose));
    await pool?.end();
    if (ownsDatabase && child.exitCode === null) {
      await admin.query("SHUTDOWN").catch(() => {});
      await Promise.race([exited, delay(5000, undefined, { ref: false })]);
    }
    await admin?.end().catch(() => {});
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill();
      await exited;
    }
    if (root) {
      const resolved = await realpath(root);
      assert.equal(dirname(resolved), tempBase);
      assert.ok(basename(resolved).startsWith("eva-tryon-test-"));
      await rm(resolved, { recursive: true, maxRetries: 10, retryDelay: 300 });
    }
  }
});

function check(name, run) {
  test(name, { skip: mysqld ? false : "Set EVA_TRYON_MYSQLD to a MySQL server binary for the isolated fixture" }, run);
}

async function api(path, { account = 1, key, body, photo = image, status = 200, code } = {}) {
  let form;
  if (body) {
    form = new FormData();
    for (const [field, value] of Array.isArray(body) ? body : Object.entries(body)) form.append(field, value);
    form.append("userImage", new Blob([photo], { type: "image/jpeg" }), "fixture.jpg");
  }
  const response = await localFetch(origin + "/api" + path, {
    method: form ? "POST" : "GET",
    body: form,
    headers: { ...(account && { Authorization: "Bearer " + tokens.get(account) }),
      ...(key && { "Idempotency-Key": key }) },
  });
  const payload = await response.json();
  assert.equal(response.status, status, JSON.stringify(payload));
  if (code) assert.equal(payload.code, code);
  if (path.startsWith("/try-on")) assert.equal(response.headers.get("cache-control"), "private, no-store");
  return payload.data;
}

const post = (account, key, body = full, options = {}) => api("/try-on", { account, key, body, status: 202, ...options });
const lookup = (account, key, options = {}) => api("/try-on/requests/by-key", { account, key, ...options });
const quota = account => api("/try-on/quota", { account });

async function reconcile(job) {
  await admin.execute("UPDATE luot_su_dung_thu_do SET xu_ly_tiep_luc=UTC_TIMESTAMP(6) WHERE ma_luot=UNHEX(?)",
    [job.id.replaceAll("-", "")]);
  await app.locals.tryOnRuntime.reconcile();
  return api("/try-on/requests/" + job.id, { account: job.account });
}

check("product detail exposes ten_dm and the frontend infers all three categories", async () => {
  for (const [id, name, category] of [[1, "Áo", "tops"], [2, "Quần", "bottoms"], [3, "Váy", "one-pieces"]]) {
    const product = await api("/products/" + id);
    assert.equal(product.ten_dm, name);
    assert.equal(inferTryOnCategory(product.ten_dm, product.ten_sp), category);
  }
});

check("auth, enum validation and product ownership checks reject requests before admission", async () => {
  const key = requestKey();
  await post(null, key, full, { status: 401, code: "AUTH_REQUIRED" });
  await post(99, key, full, { status: 403, code: "AUTH_FORBIDDEN" });
  for (const body of [
    { ...full, category: "invalid" }, { ...full, garmentPhotoType: "" },
    { ...base, resultUrl: "https://example.invalid/fixture.jpg" },
    [...Object.entries(base), ["category", "tops"], ["category", "bottoms"]],
  ]) {
    await post(1, key, body, { status: 400, code: "TRYON_REQUEST_INVALID" });
  }
  for (const body of [
    { ...full, variantId: "3" }, { ...full, productImageId: "2" },
    { ...base, productId: "4", category: "tops" },
  ]) {
    await post(1, key, body, { status: 422, code: "TRYON_PRODUCT_UNSUPPORTED" });
  }
  await post(1, key, { ...full, consentVersion: "obsolete" }, { status: 409, code: "TRYON_CONSENT_OUTDATED" });
  assert.equal(submissions.length, 0);
  assert.equal((await quota(1)).customer.remaining, 3);
});

let matrixAccount = 1;
for (const category of ["tops", "bottoms", "one-pieces"]) {
  for (const garmentPhotoType of ["auto", "flat-lay", "model"]) {
    const account = matrixAccount++;
    check(`multipart API and FAL SDK body carry ${category} / ${garmentPhotoType}`, async () => {
      const job = await post(account, requestKey(), { ...full, category, garmentPhotoType });
      assert.equal(job.state, "PROCESSING");
      const sent = submissions.at(-1);
      assert.equal(sent.category, category);
      assert.equal(sent.garment_photo_type, garmentPhotoType);
      assert.equal(sent.num_samples, 1);
      assert.match(sent.model_image, /^data:image\/jpeg;base64,/);
      assert.match(sent.garment_image, /^data:image\/jpeg;base64,/);
      assert.equal((await reconcile({ ...job, account })).state, "SUCCEEDED");
    });
  }
}

check("legacy fingerprint is byte-compatible and optional auto resolves catalog category", async () => {
  const account = 10;
  const key = requestKey();
  const body = { ...base, productId: "3" };
  const job = await post(account, key, body);
  assert.equal(submissions.at(-1).category, "one-pieces");
  assert.equal(submissions.at(-1).garment_photo_type, "auto");
  const [[row]] = await admin.execute("SELECT dau_vet, phien_ban_dau_vet FROM luot_su_dung_thu_do WHERE khoa_yeu_cau=UNHEX(?)",
    [key.replaceAll("-", "")]);
  const normalized = await normalizeTryOnImage({ buffer: image, mimetype: "image/jpeg" });
  const imageDigest = createHmac("sha256", secret).update("eva-tryon-image-v1\0").update(normalized).digest();
  const legacyFields = ["eva-tryon", 1, String(account), "3", null, null, "3",
    base.consentVersion, model, "one-pieces", "MOCK", 1];
  const legacyMac = createHmac("sha256", secret).update(JSON.stringify(legacyFields)).update("\0").update(imageDigest).digest();
  const pinned = Buffer.alloc(8);
  pinned.writeBigUInt64BE(3n);
  assert.equal(row.phien_ban_dau_vet, 1);
  assert.deepEqual(row.dau_vet, Buffer.concat([pinned, legacyMac.subarray(0, 24)]));
  await reconcile({ ...job, account });
  assert.equal((await post(account, key, body, { status: 200 })).id, job.id);
  const auto = await post(account, requestKey(), { ...base, productId: "2", category: "auto" });
  assert.equal(submissions.at(-1).category, "bottoms");
  assert.equal(submissions.at(-1).garment_photo_type, "auto");
  await reconcile({ ...auto, account });
});

check("concurrent replays, reload lookup, conflicts and private history reuse one admission", async () => {
  const account = 11;
  const key = requestKey();
  const start = submissions.length;
  const [first, duplicate] = await Promise.all([post(account, key), post(account, key)]);
  assert.equal(first.id, duplicate.id);
  assert.equal(submissions.length, start + 1);
  const held = await quota(account);
  assert.deepEqual(held.customer, { limit: 3, held: 1, counted: 0, remaining: 2 });
  await post(account, requestKey(), full, { status: 429, code: "TRYON_CUSTOMER_BUSY" });
  app.locals.tryOnRuntime = await createRuntime();
  assert.equal((await lookup(account, key)).id, first.id);
  await lookup(12, key, { status: 404, code: "TRYON_JOB_NOT_FOUND" });
  for (const body of [
    { ...full, category: "auto" }, { ...full, garmentPhotoType: "model" },
    { ...full, variantId: "1" }, { ...full, productImageId: "2" },
  ]) {
    await post(account, key, body, { status: 409, code: "TRYON_KEY_CONFLICT" });
  }
  await post(account, key, full, { photo: otherImage, status: 409, code: "TRYON_KEY_CONFLICT" });
  const completed = await reconcile({ ...first, account });
  assert.equal(completed.state, "SUCCEEDED");
  assert.equal(completed.historyId, first.id);
  assert.equal((await post(account, key, full, { status: 200 })).id, first.id);
  assert.equal((await api("/try-on/history/" + first.id, { account })).id, first.id);
  await api("/try-on/history/" + first.id, { account: 12, status: 404, code: "TRYON_JOB_NOT_FOUND" });
  assert.deepEqual((await quota(account)).customer, { limit: 3, held: 0, counted: 1, remaining: 2 });
  assert.equal(submissions.length, start + 1);
});

check("an unconfirmed receipt preserves UNKNOWN, its slot and held quota across replay", async () => {
  const account = 12;
  const key = requestKey();
  const start = submissions.length;
  loseReceipt = true;
  let unknown;
  try { unknown = await post(account, key); } finally { loseReceipt = false; }
  assert.equal(unknown.state, "UNKNOWN");
  app.locals.tryOnRuntime = await createRuntime();
  await app.locals.tryOnRuntime.reconcile();
  assert.equal((await lookup(account, key)).state, "UNKNOWN");
  assert.equal((await post(account, key)).id, unknown.id);
  assert.equal((await quota(account)).customer.held, 1);
  assert.equal((await quota(account)).customerBusy, true);
  assert.equal(submissions.length, start + 1);
});

check("customer, global concurrency and daily quota reject fresh keys while completed replays stay free", async () => {
  const account = 11;
  const start = submissions.length;
  const key = requestKey();
  const active = await post(account, key);
  await post(13, requestKey(), full, { status: 429, code: "TRYON_GLOBAL_BUSY" });
  await reconcile({ ...active, account });
  await reconcile({ ...await post(account, requestKey()), account });
  await post(account, requestKey(), full, { status: 429, code: "TRYON_DAILY_CUSTOMER_LIMIT" });
  assert.equal((await quota(account)).customer.remaining, 0);
  assert.equal(submissions.length, start + 2);
  for (let customer = 13; (await quota(customer)).global.remaining > 0; customer++) {
    assert.ok(customer < 25);
    await reconcile({ ...await post(customer, requestKey()), account: customer });
  }
  const final = await quota(25);
  assert.deepEqual(final.global, { limit: 20, held: 1, counted: 19, remaining: 0 });
  const total = submissions.length;
  await post(25, requestKey(), full, { status: 429, code: "TRYON_DAILY_GLOBAL_LIMIT" });
  assert.equal((await post(account, key, full, { status: 200 })).id, active.id);
  assert.equal(submissions.length, total);
});

import assert from "node:assert/strict";
import { execFile, fork, spawn } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import mysql from "mysql2/promise";
import { configureFixtureMfa, fixtureAdminLogin, fixtureCustomerSession, fixtureMfaRequest } from "../test/fixtures/admin-mfa.js";

const [executable, fixturePath] = process.argv.slice(2);
assert.ok(executable && fixturePath, "Usage: verify-sepay-payment-requests.mjs <mysqld> <migration-009 schema-only JSON>");
const host = "127.0.0.1";
const name = "eva_sepay_" + randomUUID().replaceAll("-", "");
const secret = "test-sepay-jwt-only";
const profile = { SEPAY_BANKING_ENABLED: "true", SEPAY_MODE: "MOCK", SEPAY_MERCHANT: "EVA_TEST",
  SEPAY_BANK_CODE: "TESTBANK", SEPAY_BANK_NAME: "Fixture Bank", SEPAY_ACCOUNT_NUMBER: "0000000042",
  SEPAY_ACCOUNT_NAME: "Fixture Receiver", SEPAY_MEMO_PREFIX: "", SEPAY_WEBHOOK_GATEWAY: "" };
const realFetch = globalThis.fetch;
const ghCalls = [];
const unexpected = [];
const ids = { customer: "9007199254740993", other: "9007199254740994", address: "9007199254741001",
  otherAddress: "9007199254741002", variant: "9007199254741005", flash: "9007199254741011", voucher: "9007199254741012" };
let directory, engine, engineExit, admin, pool, http, origin, port, adminToken;
let safeFixture = false, passed = 0, failed = 0, dropResponse = false;
const customerTokens = new Map();

async function check(id, title, work) {
  try {
    await work();
    passed++;
    console.log(`PASS ${id} ${title}`);
  } catch (error) {
    failed++;
    console.error(`FAIL ${id} ${title}`, error.stack?.split("\n").slice(0, 8).join("\n"));
    throw error;
  }
}

async function startFixture() {
  const ddl = JSON.parse(await readFile(fixturePath, "utf8"));
  assert.ok(ddl.van_don && ddl.yeu_cau_huy_van_don && !ddl.yeu_cau_thanh_toan && !ddl.giao_dich_sepay);
  for (const [table, source] of Object.entries(ddl)) {
    assert.match(table, /^[a-z][a-z_0-9]+$/);
    assert.ok(source.startsWith(`CREATE TABLE \`${table}\` (`));
  }
  const reservation = createServer().listen(0, host);
  await once(reservation, "listening");
  port = reservation.address().port;
  assert.ok(port > 1024 && port !== 3306);
  directory = await mkdtemp(join(await realpath(tmpdir()), "eva-sepay-backend-"));
  const datadir = join(directory, "mysql");
  const base = ["--no-defaults", `--datadir=${datadir}`, "--innodb-buffer-pool-size=64M", "--innodb-redo-log-capacity=32M"];
  try {
    await mkdir(datadir);
    await promisify(execFile)(executable, [...base, "--initialize-insecure"], { windowsHide: true, timeout: 120000 });
  } finally { await new Promise(resolve => reservation.close(resolve)); }
  engine = spawn(executable, [...base, `--port=${port}`, `--bind-address=${host}`, "--mysqlx=OFF", "--skip-log-bin", "--event-scheduler=OFF"],
    { windowsHide: true, stdio: "ignore" });
  engineExit = once(engine, "exit");
  for (let attempt = 0; !admin && attempt < 300; attempt++) {
    try { admin = await mysql.createConnection({ host, port, user: "root", connectTimeout: 900, multipleStatements: false }); }
    catch { if (engine.exitCode !== null) break; await delay(200); }
  }
  assert.ok(admin);
  const [[identity]] = await admin.query("SELECT @@port AS port, @@datadir AS datadir");
  assert.equal(identity.port, port);
  assert.equal(await realpath(identity.datadir), await realpath(datadir));
  safeFixture = true;
  await admin.query(`CREATE DATABASE ${name} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.changeUser({ database: name });
  const [[schema]] = await admin.query("SELECT DATABASE() AS name");
  assert.equal(schema.name, name);
  await admin.query("SET SESSION foreign_key_checks=0");
  for (const create of Object.values(ddl)) await admin.query(create);
  await admin.query("SET SESSION foreign_key_checks=1");
  const password = "fixture_" + randomUUID().replaceAll("-", "");
  await admin.query("CREATE USER 'eva_sepay_fixture'@'localhost' IDENTIFIED BY ?", [password]);
  await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON \`${name}\`.* TO 'eva_sepay_fixture'@'localhost'`);
  await seed();
  const checkoutMigration = await readFile(new URL("../migrations/014_checkout_idempotency_inventory_version.sql", import.meta.url), "utf8");
  const [stocksBefore] = await admin.query("SELECT CAST(ma_bien_the AS CHAR) AS id, so_luong_ton FROM bien_the_san_pham ORDER BY ma_bien_the");
  const [[schemaBefore]] = await admin.query(`SELECT COUNT(*) AS tables FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()`);
  for (const statement of checkoutMigration.split(";").map(text => text.trim()).filter(Boolean)) await admin.query(statement);
  if (process.argv.includes("--group-4")) await check("G4-DDL", "migration 014 adds two tables and a trigger while preserving rows", async () => {
    const [[schemaAfter]] = await admin.query(`SELECT COUNT(*) AS tables FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()`);
    assert.equal(schemaAfter.tables, schemaBefore.tables + 2);
    const [stocksAfter] = await admin.query("SELECT CAST(ma_bien_the AS CHAR) AS id, so_luong_ton FROM bien_the_san_pham ORDER BY ma_bien_the");
    assert.deepEqual(stocksAfter, stocksBefore);
    const [[info]] = await admin.query(`SELECT
      (SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND TRIGGER_NAME='bu_variant_stock_version') AS triggers,
      (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE()
        AND TABLE_NAME IN ('checkout_intent','checkout_shipping_quote')) AS links`);
    assert.deepEqual(info, { triggers: 1, links: 3 });
  });
  await configureFixtureMfa(admin, name);
  Object.assign(process.env, profile, {
    NODE_ENV: "test", DB_HOST: host, DB_PORT: String(port), DB_NAME: name, DB_USER: "eva_sepay_fixture", DB_PASSWORD: password,
    JWT_SECRET: secret, GEMINI_API_KEY: "fixture-only", GHN_TOKEN: "fixture-ghn", GHN_SHOP_ID: "888",
    GHN_API_URL: "https://dev-online-gateway.ghn.vn/shiip/public-api", GHN_SHIPPING_CHECKOUT_ENABLED: "true", GHN_SHIPMENT_ENABLED: "true",
    GHN_FROM_DISTRICT_ID: "1452", GHN_FROM_WARD_CODE: "21012", GHN_ITEM_WEIGHT_GRAMS: "300", GHN_PACKAGING_WEIGHT_GRAMS: "200",
    GHN_PACKAGE_LENGTH_CM: "30", GHN_PACKAGE_WIDTH_CM: "25", GHN_PACKAGING_HEIGHT_CM: "5", GHN_ITEM_HEIGHT_CM: "5", GHN_QUOTE_TTL_SECONDS: "300",
    GHN_SHIPMENT_FROM_PROVINCE_ID: "202", GHN_SHIPMENT_FROM_NAME: "Fixture Sender", GHN_SHIPMENT_FROM_PHONE: "0900000002",
    GHN_SHIPMENT_FROM_ADDRESS: "Fixture Street", GHN_SHIPMENT_FROM_PROVINCE_NAME: "Fixture Province",
    GHN_SHIPMENT_FROM_DISTRICT_NAME: "Fixture District", GHN_SHIPMENT_FROM_WARD_NAME: "Fixture Ward",
    GHN_SHIPMENT_REQUIRED_NOTE: "KHONGCHOXEMHANG",
  });
  globalThis.fetch = async (url, options) => {
    const routes = { "/available-services": [{ service_id: 53320, service_type_id: 2 }], "/fee": { total: 23000 },
      "/leadtime": { leadtime: 1797000000 } };
    const base = process.env.GHN_API_URL + "/v2/shipping-order";
    const path = String(url).slice(base.length);
    if (!String(url).startsWith(base) || !Object.hasOwn(routes, path) || options?.method !== "POST") {
      unexpected.push(String(url));
      throw new Error("External request blocked by fixture");
    }
    ghCalls.push(path);
    return Response.json({ code: 200, data: routes[path] });
  };
  ({ default: pool } = await import("../src/config/database.js"));
  const [[connected]] = await pool.query("SELECT DATABASE() AS name, @@port AS port");
  assert.deepEqual(connected, { name, port });
  const { default: app } = await import("../src/app.js");
  for (const id of ["2",ids.customer,ids.other]) customerTokens.set(id,await fixtureCustomerSession(admin,id));
  http = createServer((req, res) => {
    if (dropResponse && ["/api/checkout", "/api/payment/sepay/webhook"].includes(req.url) && req.method === "POST") {
      dropResponse = false;
      const end = res.end.bind(res);
      res.end = (...args) => [200, 201].includes(res.statusCode) ? res.destroy() : end(...args);
    }
    app(req, res);
  }).listen(0, host);
  await once(http, "listening");
  origin = `http://${host}:${http.address().port}`;
  ({ token: adminToken } = await fixtureAdminLogin({ sql: admin, request: fixtureMfaRequest(origin, realFetch) }));
}

async function seed() {
  const statements = [
    `INSERT INTO tai_khoan (ma_tk,email,mat_khau,vai_tro) VALUES (1,'admin@example.invalid','fixture','ADMIN'),(2,'cod@example.invalid','fixture','CUSTOMER'),
      (${ids.customer},'owner@example.invalid','fixture','CUSTOMER'),(${ids.other},'other@example.invalid','fixture','CUSTOMER')`,
    `INSERT INTO khach_hang (ma_kh,ma_tk,ho_ten) VALUES (2,2,'Fixture COD'),(${ids.customer},${ids.customer},'Fixture Owner'),(${ids.other},${ids.other},'Fixture Other')`,
    `INSERT INTO dia_chi (ma_dia_chi, ma_kh, nguoi_nhan, so_dien_thoai, dia_chi_chi_tiet, phuong_xa, quan_huyen, tinh_thanh,
      ghn_province_id, ghn_district_id, ghn_ward_code, ghn_address_version) VALUES
      (${ids.address},${ids.customer},'Owner','0900000042','Fixture 1','Ward','District','Province',202,1452,'21012',1),
      (${ids.otherAddress},${ids.other},'Other','0900000043','Fixture 2','Ward','District','Province',202,1452,'21012',1),
      (1,2,'Owner','0900000042','Fixture 1','Ward','District','Province',202,1452,'21012',1)`,
    "INSERT INTO danh_muc (ma_dm,ten_dm) VALUES (1,'Fixture')",
    "INSERT INTO mau_sac (ma_mau,ten_mau) VALUES (1,'Fixture')",
    "INSERT INTO kich_thuoc (ma_size,ten_size) VALUES (1,'Fixture')",
    "INSERT INTO san_pham (ma_sp,ma_dm,ten_sp,slug,gia) VALUES (1,1,'Fixture','fixture',125000),(2,1,'Fraction','fixture-fraction',125000.01)",
    `INSERT INTO bien_the_san_pham (ma_bien_the,ma_sp,ma_mau,ma_size,sku,so_luong_ton,gia_rieng)
      VALUES (${ids.variant},1,1,1,'PAY-FX',200,NULL),(1,2,1,1,'PAY-COD',200,125000.01)`,
    `INSERT INTO voucher (ma_voucher,ma_code,ten_voucher,loai_giam,gia_tri_giam,so_luong,da_su_dung,ngay_bat_dau,ngay_ket_thuc,is_flash_sale)
      VALUES (${ids.flash},'FLASH','Fixture Flash','PERCENT',20,200,0,NOW()-INTERVAL 1 HOUR,NOW()+INTERVAL 1 HOUR,1),
      (${ids.voucher},'REGULAR','Fixture Voucher','FIXED',10000,200,0,NOW()-INTERVAL 1 HOUR,NOW()+INTERVAL 1 HOUR,0)`,
  ];
  for (const sql of statements) await admin.query(sql);
}

const token = (account, role = "CUSTOMER") => role === "ADMIN" ? adminToken : customerTokens.get(String(account)) ?? "fixture-invalid";
async function request(path, { body, key, owner = ids.customer, role, target = origin, method = body === undefined ? "GET" : "POST" } = {}) {
  const headers = { ...(owner && { Authorization: `Bearer ${token(owner, role)}` }),
    ...(key !== undefined && { "Idempotency-Key": key }), ...(body !== undefined && !(body instanceof FormData) && { "Content-Type": "application/json" }) };
  const response = await realFetch(target + path, { method, headers, body: body === undefined || body instanceof FormData ? body : JSON.stringify(body) });
  return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
}

function expect(response, status, code) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  if (code) assert.equal(response.body?.code, code);
  return response.body?.data;
}

const bankingCart = (fields = {}) => ({ phuong_thuc: "BANKING", ma_dia_chi: ids.address,
  items: [{ ma_bien_the: ids.variant, so_luong: 2 }], ma_voucher: ids.voucher, ...fields });
const order = (body, key, owner) => request("/api/checkout", { body, key, owner });
const read = (id, type, options) => request(`/api/payment/orders/${id}/${type}`, options);

async function quote(fields, owner) {
  const cart = bankingCart(fields);
  const result = expect(await request("/api/checkout/quote", { body: cart, owner }), 200);
  return { ...cart, quote_id: result.shipping_quote.quote_id, expected_pricing: result.pricing_exact ?? result.pricing };
}

async function state() {
  const [[row]] = await admin.query(`SELECT
    (SELECT COUNT(*) FROM don_hang) AS orders, (SELECT COUNT(*) FROM thanh_toan) AS payments,
    (SELECT COUNT(*) FROM yeu_cau_thanh_toan) AS intents, (SELECT COUNT(*) FROM chi_tiet_don_hang) AS line_count,
    (SELECT COALESCE(SUM(so_luong_ton),0) FROM bien_the_san_pham) AS stock,
    (SELECT COALESCE(SUM(da_su_dung),0) FROM voucher) AS used, (SELECT COUNT(*) FROM van_don) AS shipments`);
  return row;
}

async function withConnectionFault(fault, work) {
  const original = pool.getConnection.bind(pool);
  pool.getConnection = async () => {
    const connection = await original();
    return new Proxy(connection, { get(target, prop) {
      const value = target[prop];
      if (typeof value !== "function") return value;
      return (...args) => fault(target, prop, args, () => value.apply(target, args));
    } });
  };
  try { return await work(); } finally { pool.getConnection = original; }
}

async function loadMigration() {
  const sql = await readFile(new URL("../migrations/010_create_sepay_payment_tables.sql", import.meta.url), "utf8");
  const statements = sql.replace(/^--[^\r\n]*$/gm, "").split(";").map(text => text.trim()).filter(Boolean);
  assert.deepEqual(statements.map(s => s.match(/^CREATE TABLE (\w+) \(/)?.[1]), ["yeu_cau_thanh_toan", "giao_dich_sepay"]);
  assert.ok(safeFixture && port !== 3306 && name.startsWith("eva_sepay_"));
  for (const statement of statements) await admin.query(statement);
  for (const table of ["don_hang", "thanh_toan", "yeu_cau_thanh_toan"]) {
    await admin.query(`ALTER TABLE ${table} AUTO_INCREMENT=9007199254740993`);
  }
}

async function runCases() {
  const { bankingAmount } = await import("../src/utils/banking-money.js");
  const { readSepayProfile } = await import("../src/config/sepay.js");
  const cod = { phuong_thuc: undefined, ma_dia_chi: 1, ma_voucher: null, items: [{ ma_bien_the: 1, so_luong: 1 }] };
  await check("53-01", "pre-010 blocks BANKING while COD quote and checkout work", async () => {
    expect(await request("/api/checkout/quote", { body: bankingCart() }), 503, "BANKING_UNAVAILABLE");
    const draft = await quote(cod, "2");
    const result = expect(await order(draft, randomUUID(), "2"), 201);
    assert.equal(result.phuong_thuc, "COD");
    assert.equal(result.tong_tien, 148000.01);
    assert.equal(result.payment, undefined);
    expect(await read(result.ma_dh, "request", { owner: "2" }), 404, "PAYMENT_REQUEST_NOT_FOUND");
    expect(await order({ ...bankingCart(), quote_id: "A".repeat(43), expected_pricing: {
      tam_tinh: "200000.00", tien_giam: "10000.00", phi_van_chuyen: "23000.00", tong_tien: "213000.00",
      chi_tiet: [{ ma_bien_the: ids.variant, so_luong: 2, don_gia: "100000.00", ma_flash_sale: ids.flash }],
    } }, randomUUID()), 503, "BANKING_UNAVAILABLE");
  });

  await loadMigration();
  await check("53-02", "feature flag and bad configuration fail closed with no provider requests", async () => {
    const original = await quote();
    const calls = ghCalls.length;
    for (const overrides of [{ SEPAY_BANKING_ENABLED: "false" }, { SEPAY_ACCOUNT_NUMBER: "wrong value" }, { SEPAY_MODE: "invalid" },
      { SEPAY_BANK_NAME: "" }, { GHN_SHIPPING_CHECKOUT_ENABLED: "false" }]) {
      Object.assign(process.env, overrides);
      try {
        expect(await request("/api/checkout/quote", { body: bankingCart() }), 503, "BANKING_UNAVAILABLE");
        expect(await order(original, randomUUID()), 503, "BANKING_UNAVAILABLE");
      } finally { Object.assign(process.env, profile, { GHN_SHIPPING_CHECKOUT_ENABLED: "true" }); }
    }
    assert.equal(ghCalls.length, calls);
    assert.equal(readSepayProfile({ ...process.env, NODE_ENV: "production" }), null);
    assert.equal(readSepayProfile({ ...process.env, SEPAY_MODE: "TEST" }).environment, "TEST");
    assert.equal(readSepayProfile({ ...process.env, SEPAY_MODE: "LIVE" }).environment, "LIVE");
  });
  await check("53-03", "owned BANKING pricing, key/input validation and quote mode binding", async () => {
    expect(await request("/api/checkout/quote", { body: bankingCart({ phuong_thuc: "MOMO" }) }), 400, "CHECKOUT_METHOD_INVALID");
    const draft = await quote();
    expect(await order(draft), 400, "IDEMPOTENCY_KEY_REQUIRED");
    expect(await order(draft, "invalid"), 400, "IDEMPOTENCY_KEY_INVALID");
    expect(await request("/api/checkout/quote", { body: bankingCart({ ma_dia_chi: Number(ids.address) }) }), 400, "INVALID_ADDRESS");
    const codDraft = await quote(cod, "2");
    const exact = { ...draft, ma_dia_chi: "1", quote_id: codDraft.quote_id };
    expect(await order(exact, randomUUID(), "2"), 409, "SHIPPING_QUOTE_INVALID");
  });

  let created, baseDraft, baseKey, originalInstructions;
  await check("53-04", "atomic BANKING applies Flash Sale, Voucher and GHN, with exact BIGINT IDs", async () => {
    baseDraft = await quote();
    baseKey = randomUUID();
    assert.deepEqual(baseDraft.expected_pricing.chi_tiet.map(x => [x.ma_bien_the, x.don_gia, x.ma_flash_sale]),
      [[ids.variant, "100000.00", ids.flash]]);
    assert.deepEqual([baseDraft.expected_pricing.tam_tinh, baseDraft.expected_pricing.tien_giam, baseDraft.expected_pricing.phi_van_chuyen,
      baseDraft.expected_pricing.tong_tien], ["200000.00", "10000.00", "23000.00", "213000.00"]);
    const before = await state(), calls = ghCalls.length;
    created = expect(await order({ ...baseDraft, amount_vnd: "1", account_number: "untrusted", transfer_code: "untrusted", payment_status: "PAID" }, baseKey), 201);
    assert.equal(created.ma_dh, "9007199254740993");
    assert.equal(created.payment.request_id, "9007199254740993");
    assert.equal(created.payment.payment_status, "PENDING");
    assert.equal(created.tong_tien, "213000.00");
    assert.equal(created.chi_tiet[0].ma_bien_the, ids.variant);
    assert.equal(created.chi_tiet[0].ma_flash_sale, ids.flash);
    const after = await state();
    for (const key of ["orders", "payments", "intents", "line_count"]) assert.equal(after[key], before[key] + 1);
    assert.equal(BigInt(after.stock), BigInt(before.stock) - 2n);
    assert.equal(BigInt(after.used), BigInt(before.used) + 3n);
    assert.equal(after.shipments, before.shipments);
    assert.equal(ghCalls.length, calls);
  });
  await check("53-05", "frontend price tampering conflicts and leaves all records unchanged", async () => {
    const draft = await quote();
    const before = await state();
    const res = await order({ ...draft, expected_pricing: { ...draft.expected_pricing, tong_tien: "1.00" } }, randomUUID());
    expect(res, 409);
    assert.equal(res.body.pricing_exact.tong_tien, "213000.00");
    assert.deepEqual(await state(), before);
  });
  await check("53-06", "fractional, zero, malformed, overflow and lossy numbers blocked before SQL writes", async () => {
    const draft = await quote();
    const before = await state();
    let inserts = 0;
    await withConnectionFault((_conn, method, args, execute) => {
      if (["query", "execute"].includes(method) && /^(?:INSERT|UPDATE)/i.test(args[0])) inserts++;
      return execute();
    }, async () => {
      for (const total of ["125000.001", "213000.01", "-1.00", "0.00", "1e3", "10000000000000.00", 213000]) {
        expect(await order({ ...draft, expected_pricing: { ...draft.expected_pricing, tong_tien: total } }, randomUUID()), 422, "BANKING_AMOUNT_NOT_SUPPORTED");
      }
      expect(await request("/api/checkout/quote", { body: bankingCart({ ma_voucher: null, items: [{ ma_bien_the: "1", so_luong: 1 }] }) }),
        422, "BANKING_AMOUNT_NOT_SUPPORTED");
    });
    assert.equal(bankingAmount("125000.00"), "125000");
    assert.equal(bankingAmount("9999999999999.00"), "9999999999999");
    assert.equal(inserts, 0);
    assert.deepEqual(await state(), before);
  });
  await check("53-07", "owner GET returns stored instructions, timestamp and deadline without mutations", async () => {
    const before = await state();
    const requestResult = await read(created.ma_dh, "request");
    const first = expect(requestResult, 200);
    assert.equal(first.display_status, "PAYABLE");
    assert.equal(first.request_id, created.payment.request_id);
    originalInstructions = first.instructions;
    assert.deepEqual(first.instructions.vietqr, { acc: profile.SEPAY_ACCOUNT_NUMBER, bank: profile.SEPAY_BANK_CODE,
      amount: "213000", des: first.instructions.transfer_code });
    assert.match(first.instructions.transfer_code, /^EVA[A-F0-9]{20}$/);
    assert.equal(first.instructions.qr_image_url, null);
    assert.equal(first.instructions.qr_mode, "MOCK");
    assert.match(first.server_time, /\.\d{6}Z$/);
    assert.equal(requestResult.headers.get("cache-control"), "private, no-store");
    assert.match(requestResult.headers.get("vary"), /Authorization/i);
    const [[{ duration }]] = await admin.query("SELECT TIMESTAMPDIFF(MICROSECOND, tao_luc, het_han_luc) AS duration FROM yeu_cau_thanh_toan LIMIT 1");
    assert.equal(duration, 900_000_000);
    const second = expect(await read(created.ma_dh, "request"), 200);
    assert.equal(second.expires_at, first.expires_at);
    const status = expect(await read(created.ma_dh, "status"), 200);
    assert.equal(status.instructions, undefined);
    assert.deepEqual(await state(), before);
  });
  await check("53-08", "owner authorization and precise order ID boundaries", async () => {
    for (const [options, status, code] of [[{ owner: ids.other }, 404, "PAYMENT_REQUEST_NOT_FOUND"],
      [{ owner: null }, 401, "AUTH_REQUIRED"], [{ owner: "1", role: "ADMIN" }, 403, "AUTH_FORBIDDEN"]]) {
      const result = await read(created.ma_dh, "request", options);
      expect(result, status, code);
      assert.match(result.headers.get("cache-control"), /no-store/);
    }
    expect(await read("18446744073709551615", "status"), 404, "PAYMENT_REQUEST_NOT_FOUND");
    expect(await read("18446744073709551616", "status"), 400, "INVALID_ORDER_ID");
    expect(await read("09007199254740993", "status"), 400, "INVALID_ORDER_ID");
  });
  await check("53-09", "configuration drift cannot change the stored receiver snapshot", async () => {
    const [[before]] = await admin.query("SELECT pham_vi_nhan FROM yeu_cau_thanh_toan LIMIT 1");
    process.env.SEPAY_ACCOUNT_NUMBER = "0000000043";
    try {
      const current = expect(await read(created.ma_dh, "request"), 200);
      assert.equal(current.display_status, "PAYMENT_UNAVAILABLE");
      assert.equal(current.instructions, null);
    } finally { Object.assign(process.env, profile); }
    assert.deepEqual(expect(await read(created.ma_dh, "request"), 200).instructions, originalInstructions);
    const [[after]] = await admin.query("SELECT pham_vi_nhan FROM yeu_cau_thanh_toan LIMIT 1");
    assert.deepEqual(after, before);
  });
  await check("53-10", "process-clock quote expiry, changed stock and disabled checkout still allow committed replay", async () => {
    const before = await state();
    const savedNow = Date.now;
    const future = savedNow() + 360_000;
    Date.now = () => future;
    process.env.SEPAY_BANKING_ENABLED = "false";
    try {
      const replayed = expect(await order(baseDraft, baseKey), 200);
      assert.equal(replayed.ma_dh, created.ma_dh);
      assert.deepEqual(replayed.payment, { ...created.payment, replayed: true });
    } finally { Date.now = savedNow; Object.assign(process.env, profile); }
    assert.deepEqual(await state(), before);
  });
  await check("53-11", "same key and normalized business payload replay, mutated cart or owner cannot reuse it", async () => {
    const before = await state();
    const splitItems = { ...baseDraft, items: [{ ma_bien_the: ids.variant, so_luong: 1 }, { ma_bien_the: ids.variant, so_luong: "1" }] };
    assert.equal(expect(await order(splitItems, baseKey), 200).ma_dh, created.ma_dh);
    expect(await order({ ...baseDraft, items: [{ ma_bien_the: ids.variant, so_luong: 3 }] }, baseKey), 409, "CHECKOUT_IDEMPOTENCY_CONFLICT");
    expect(await order(baseDraft, baseKey, ids.other), 404, "ADDRESS_NOT_FOUND");
    assert.deepEqual(await state(), before);
  });
  await check("53-12", "parallel requests same key, one commit and one replay", async () => {
    const draft = await quote(), key = randomUUID();
    const before = await state();
    const [first, second] = await Promise.all([order(draft, key), order(draft, key)]);
    assert.deepEqual([first.status, second.status].sort(), [200, 201]);
    assert.equal(first.body.data.ma_dh, second.body.data.ma_dh);
    const after = await state();
    assert.equal(after.orders, before.orders + 1);
    assert.equal(BigInt(after.used), BigInt(before.used) + 3n);
    assert.equal(BigInt(after.stock), BigInt(before.stock) - 2n);
  });
  await check("53-13", "parallel owners sharing a key keep independent orders and payment requests", async () => {
    const first = await quote(), second = await quote({ ma_dia_chi: ids.otherAddress }, ids.other), key = randomUUID();
    const before = await state();
    const responses = await Promise.all([order(first, key), order(second, key, ids.other)]);
    assert.deepEqual(responses.map(r => r.status), [201, 201]);
    assert.notEqual(responses[0].body.data.payment.request_id, responses[1].body.data.payment.request_id);
    expect(await read(responses[0].body.data.ma_dh, "request", { owner: ids.other }), 404, "PAYMENT_REQUEST_NOT_FOUND");
    assert.equal((await state()).orders, before.orders + 2);
  });
  await check("53-14", "two independent valid quotes and keys can create two orders", async () => {
    const [first, second] = await Promise.all([quote(), quote()]);
    const results = await Promise.all([order(first, randomUUID()), order(second, randomUUID())]);
    assert.notEqual(expect(results[0], 201).ma_dh, expect(results[1], 201).ma_dh);
  });
  await check("53-15", "payment intent insert failure rolls back order, lines, inventory and promotions", async () => {
    const draft = await quote(), key = randomUUID(), before = await state();
    await withConnectionFault((_conn, method, args, execute) => {
      if (method === "execute" && args[0].includes("INSERT INTO yeu_cau_thanh_toan")) throw new Error("fixture intent write rejected");
      return execute();
    }, async () => expect(await order(draft, key), 500, "SHIPPING_CHECKOUT_FAILED"));
    assert.deepEqual(await state(), before);
    expect(await order(draft, key), 201);
  });
  await check("53-16", "stock and voucher write failures restore all earlier changes", async () => {
    for (const sql of [/UPDATE bien_the_san_pham/, /UPDATE voucher[\s\S]+is_flash_sale = 0/]) {
      const draft = await quote(), before = await state();
      await withConnectionFault((_conn, method, args, execute) => {
        if (method === "query" && sql.test(args[0])) return [{ affectedRows: 0 }];
        return execute();
      }, async () => expect(await order(draft, randomUUID()), 409));
      assert.deepEqual(await state(), before);
    }
  });
  await check("53-17", "transfer-code collision retries by unique index, bounded failure rolls back", async () => {
    for (const persistent of [false, true]) {
      const draft = await quote(), before = await state();
      let attempts = 0;
      await withConnectionFault((conn, method, args, execute) => {
        if (method === "execute" && args[0].includes("INSERT INTO yeu_cau_thanh_toan")) {
          attempts++;
          if (persistent || attempts === 1) {
            const values = [...args[1]];
            values[3] = originalInstructions.transfer_code;
            return conn.execute(args[0], values);
          }
        }
        return execute();
      }, async () => expect(await order(draft, randomUUID()), persistent ? 503 : 201, persistent ? "TRANSFER_CODE_UNAVAILABLE" : undefined));
      assert.equal(attempts, persistent ? 3 : 2);
      if (persistent) assert.deepEqual(await state(), before);
    }
    const [[codes]] = await admin.query("SELECT COUNT(*) AS total, COUNT(DISTINCT ma_chuyen_khoan) AS unique_count FROM yeu_cau_thanh_toan");
    assert.equal(codes.total, codes.unique_count);
  });
  await check("53-18", "lost HTTP response after commit is recovered with the same key", async () => {
    const draft = await quote(), key = randomUUID(), before = await state();
    dropResponse = true;
    await assert.rejects(() => order(draft, key), { name: "TypeError" });
    const recovered = expect(await order(draft, key), 200);
    assert.equal(recovered.payment.replayed, true);
    assert.equal((await state()).orders, before.orders + 1);
  });
  await check("53-19", "lost MySQL COMMIT acknowledgement recovers committed result via primary", async () => {
    const draft = await quote(), key = randomUUID(), before = await state();
    await withConnectionFault(async (_conn, method, _args, execute) => {
      const result = await execute();
      if (method === "commit") throw Object.assign(new Error("fixture acknowledgement lost"), { code: "ECONNRESET" });
      return result;
    }, async () => expect(await order(draft, key), 200));
    expect(await order(draft, key), 200);
    assert.equal((await state()).orders, before.orders + 1);
  });
  await check("53-20", "unresolved commit returns 503 and same-key retry can reuse the rolled-back quote", async () => {
    const draft = await quote(), key = randomUUID(), before = await state();
    await withConnectionFault((_conn, method, _args, execute) => {
      if (method === "commit") throw Object.assign(new Error("fixture commit outcome unavailable"), { code: "ECONNRESET" });
      return execute();
    }, async () => expect(await order(draft, key), 503, "CHECKOUT_COMMIT_UNKNOWN"));
    assert.deepEqual(await state(), before);
    expect(await order(draft, key), 201);
    expect(await order(draft, randomUUID()), 409, "SHIPPING_QUOTE_ALREADY_USED");
    expect(await order({ ...draft, ghi_chu: "different checkout intent" }, key), 409, "CHECKOUT_IDEMPOTENCY_CONFLICT");
    assert.equal((await state()).orders, before.orders + 1);
  });
  await check("53-21", "database deadline stops instructions without modifying the order or redeeming stock", async () => {
    await admin.execute(`UPDATE yeu_cau_thanh_toan SET tao_luc=UTC_TIMESTAMP(6)-INTERVAL 16 MINUTE,
      het_han_luc=tao_luc+INTERVAL 15 MINUTE, thu_lai_sau=het_han_luc, cap_nhat_luc=tao_luc
      WHERE ma_yeu_cau=CAST(? AS UNSIGNED)`, [created.payment.request_id]);
    const before = await state();
    const result = expect(await read(created.ma_dh, "request"), 200);
    assert.equal(result.display_status, "EXPIRING");
    assert.equal(result.request_status, "OPEN");
    assert.equal(result.instructions, null);
    assert.equal(result.payment_status, "PENDING");
    assert.deepEqual(await state(), before);
    await admin.execute(`UPDATE yeu_cau_thanh_toan SET trang_thai='EXPIRED', dong_luc=UTC_TIMESTAMP(6),
      cap_nhat_luc=UTC_TIMESTAMP(6), ly_do_dong='EXPIRED_WITH_REVIEW' WHERE ma_yeu_cau=CAST(? AS UNSIGNED)`, [created.payment.request_id]);
    const closed = expect(await read(created.ma_dh, "request"), 200);
    assert.equal(closed.display_status, "EXPIRED");
    assert.equal(closed.has_payment_review, true);
    assert.equal(closed.instructions, null);
  });
  await check("53-22", "BANKING/PENDING blocks fulfillment, shipment and customer PAID writes", async () => {
    const normal = expect(await order(await quote(), randomUUID()), 201);
    const target = `/api/orders/${normal.ma_dh}`;
    expect(await request(`${target}/status`, { owner: "1", role: "ADMIN", method: "PATCH", body: { trang_thai: "CONFIRMED" } }), 409, "BANKING_NOT_VERIFIED");
    expect(await request(`${target}/shipments`, { owner: "1", role: "ADMIN", body: {} }), 409, "SHIPMENT_ORDER_INELIGIBLE");
    await admin.execute("UPDATE don_hang SET trang_thai='PACKING' WHERE ma_dh=CAST(? AS UNSIGNED)", [normal.ma_dh]);
    expect(await request(`${target}/shipments`, { owner: "1", role: "ADMIN", body: {} }), 422, "SHIPMENT_PAYMENT_INVALID");
    assert.equal(expect(await read(normal.ma_dh, "request"), 200).instructions, null);
    expect(await request(`/api/payment/orders/${normal.ma_dh}/status`, { method: "PATCH", body: { payment_status: "PAID" } }), 404);
    expect(await request(`${target}/status`, { method: "PATCH", body: { trang_thai: "CONFIRMED", payment_status: "PAID" } }), 403);
    assert.equal(expect(await read(normal.ma_dh, "status"), 200).payment_status, "PENDING");
    assert.deepEqual(unexpected, []);
  });
  await check("53-23", "missing ledger idempotency index fails closed even when both tables exist", async () => {
    const draft = await quote(), before = await state(), calls = ghCalls.length;
    await admin.query("ALTER TABLE giao_dich_sepay DROP INDEX uq_gds_api_v2");
    try {
      expect(await request("/api/checkout/quote", { body: bankingCart() }), 503, "BANKING_UNAVAILABLE");
      expect(await order(draft, randomUUID()), 503, "BANKING_UNAVAILABLE");
      expect(await read(created.ma_dh, "request"), 404, "PAYMENT_REQUEST_NOT_FOUND");
      assert.equal(ghCalls.length, calls);
      assert.deepEqual(await state(), before);
    } finally {
      await admin.query("ALTER TABLE giao_dich_sepay ADD UNIQUE KEY uq_gds_api_v2 (provider,ma_merchant,moi_truong,api_v2_id)");
    }
  });
  await check("53-24", "Flash Sale and percentage Voucher round at existing business steps with exact cents", async () => {
    await admin.execute("UPDATE san_pham SET gia=? WHERE ma_sp=1", ["100005.00"]);
    await admin.execute("UPDATE voucher SET gia_tri_giam=? WHERE ma_voucher=CAST(? AS UNSIGNED)", ["12.50", ids.flash]);
    await admin.execute("UPDATE voucher SET loai_giam='PERCENT', gia_tri_giam=? WHERE ma_voucher=CAST(? AS UNSIGNED)", ["33.33", ids.voucher]);
    try {
      const draft = await quote({ items: [{ ma_bien_the: ids.variant, so_luong: 1 }] });
      assert.deepEqual([draft.expected_pricing.tam_tinh, draft.expected_pricing.tien_giam, draft.expected_pricing.tong_tien],
        ["87504.00", "29165.00", "81339.00"]);
      const result = expect(await order(draft, randomUUID()), 201);
      assert.equal(result.tong_tien, "81339.00");
      assert.equal(expect(await read(result.ma_dh, "status"), 200).amount_vnd, "81339");
    } finally {
      await admin.execute("UPDATE san_pham SET gia=? WHERE ma_sp=1", ["125000.00"]);
      await admin.execute("UPDATE voucher SET gia_tri_giam=? WHERE ma_voucher=CAST(? AS UNSIGNED)", ["20.00", ids.flash]);
      await admin.execute("UPDATE voucher SET loai_giam='FIXED', gia_tri_giam=? WHERE ma_voucher=CAST(? AS UNSIGNED)", ["10000.00", ids.voucher]);
    }
  });
  await check("53-25", "synthetic LIVE profile builds the documented QR URL without networking", async () => {
    Object.assign(process.env, { SEPAY_MODE: "LIVE", SEPAY_MEMO_PREFIX: "SEVQR" });
    try {
      const draft = await quote(), ghCount = ghCalls.length;
      const result = expect(await order(draft, randomUUID()), 201);
      const instructions = expect(await read(result.ma_dh, "request"), 200).instructions;
      const url = new URL(instructions.qr_image_url);
      assert.equal(url.origin + url.pathname, "https://vietqr.app/img");
      assert.deepEqual(Object.fromEntries(url.searchParams), instructions.vietqr);
      assert.equal(instructions.vietqr.des, "SEVQR " + instructions.transfer_code);
      assert.equal(instructions.environment, "LIVE");
      assert.equal(ghCalls.length, ghCount);
      assert.deepEqual(unexpected, []);
    } finally { Object.assign(process.env, profile); }
  });
  await check("FREE-SHIPPING-SEPAY", "waived fee uses the post-discount amount in LIVE VietQR and preserves the GHN quote", async () => {
    const items = [{ ma_bien_the: ids.variant, so_luong: 1 }];
    Object.assign(process.env, { SEPAY_MODE: "LIVE", SEPAY_MEMO_PREFIX: "SEVQR" });
    await admin.execute("UPDATE san_pham SET gia=? WHERE ma_sp=1", ["625000.00"]);
    try {
      const draft = await quote({ items, ma_voucher: null });
      assert.deepEqual([draft.expected_pricing.tam_tinh, draft.expected_pricing.phi_van_chuyen, draft.expected_pricing.tong_tien],
        ["500000.00", "0.00", "500000.00"]);
      const discounted = await quote({ items });
      assert.deepEqual([discounted.expected_pricing.tien_giam, discounted.expected_pricing.phi_van_chuyen, discounted.expected_pricing.tong_tien],
        ["10000.00", "23000.00", "513000.00"]);
      const tampered = { ...draft, expected_pricing: { ...draft.expected_pricing, phi_van_chuyen: "1.00", tong_tien: "500001.00" } };
      expect(await order(tampered, randomUUID()), 409);
      const key = randomUUID();
      const created = expect(await order(draft, key), 201);
      const calls = ghCalls.length;
      assert.equal(expect(await order(draft, key), 200).ma_dh, created.ma_dh);
      const payment = expect(await read(created.ma_dh, "request"), 200);
      assert.equal(payment.amount_vnd, "500000");
      assert.equal(payment.instructions.vietqr.amount, payment.amount_vnd);
      assert.equal(new URL(payment.instructions.qr_image_url).searchParams.get("amount"), payment.amount_vnd);
      const [[saved]] = await admin.execute(`SELECT dh.phi_van_chuyen, dh.tong_tien, dh.shipping_quote_snapshot, tt.so_tien
        FROM don_hang dh JOIN thanh_toan tt ON tt.ma_dh = dh.ma_dh WHERE dh.ma_dh = CAST(? AS UNSIGNED)`, [created.ma_dh]);
      const savedQuote = saved.shipping_quote_snapshot;
      assert.deepEqual([saved.phi_van_chuyen, saved.tong_tien, saved.so_tien, savedQuote.fee, savedQuote.customer_fee, savedQuote.merchant_subsidy],
        ["0.00", "500000.00", "500000.00", 23000, 0, 23000]);
      const { buildGhnShipmentPayload, requireGhnShipmentConfig } = await import("../src/services/ghn-shipment.service.js");
      const config = requireGhnShipmentConfig({ forCreate: true });
      const paid = [{ phuong_thuc: "BANKING", trang_thai: "PAID", so_tien: saved.so_tien, ma_giao_dich: "fixture-settlement" }];
      const address = { nguoi_nhan: "Fixture Owner", so_dien_thoai: "0900000042", dia_chi_chi_tiet: "Fixture Street",
        tinh_thanh: "Fixture Province", quan_huyen: "Fixture District", phuong_xa: "Fixture Ward",
        ghn_address_version: 1, ghn_province_id: 202, ghn_district_id: 1452, ghn_ward_code: "21012" };
      const line = [{ ten_san_pham: "Fixture", so_luong: 1 }];
      const shipment = buildGhnShipmentPayload(config, { ...saved, shipping_address_snapshot: address }, line, paid, "fixture");
      assert.equal(shipment.cod_amount, 0);
      assert.equal(shipment.payment_type_id, 1);
      assert.equal(ghCalls.length, calls);
      assert.deepEqual(unexpected, []);
    } finally {
      Object.assign(process.env, profile);
      await admin.execute("UPDATE san_pham SET gia=? WHERE ma_sp=1", ["125000.00"]);
    }
  });
}

async function runWebhookCases() {
  const secret = "fixture-webhook-hmac";
  process.env.SEPAY_WEBHOOK_ENABLED = "true";
  process.env.SEPAY_WEBHOOK_SECRET = secret;
  const path = "/api/payment/sepay/webhook";
  let sequence = 9007199254741993n;
  const transfer = async () => {
    const orderData = expect(await order(await quote(), randomUUID()), 201);
    const data = expect(await read(orderData.ma_dh, "request"), 200);
    const code = data.instructions.transfer_code;
    await admin.execute(`UPDATE yeu_cau_thanh_toan SET tao_luc=UTC_TIMESTAMP(6)-INTERVAL 2 MINUTE,
      het_han_luc=tao_luc+INTERVAL 15 MINUTE, thu_lai_sau=het_han_luc, cap_nhat_luc=tao_luc
      WHERE ma_yeu_cau=CAST(? AS UNSIGNED)`, [data.request_id]);
    const time = new Date(Date.now() + 7 * 3600000 - 60_000).toISOString().slice(0, 19).replace("T", " ");
    return { orderData, payload: { id: (sequence++).toString(), gateway: process.env.SEPAY_WEBHOOK_GATEWAY || process.env.SEPAY_BANK_CODE,
      transactionDate: time, accountNumber: process.env.SEPAY_ACCOUNT_NUMBER, subAccount: "",
      code, content: code, transferType: "in", transferAmount: data.instructions.amount_vnd, referenceCode: "FIXTURE_REF" } };
  };
  const encode = (payload, space) => JSON.stringify(payload, null, space)
    .replace(/("(?:id|transferAmount)"\s*:\s*)"([0-9.]+)"/g, "$1$2");
  async function send(raw, { signingKey = secret, timestamp = String(Math.floor(Date.now() / 1000)), signature,
    contentType = "application/json", signedBody = raw } = {}) {
    const hmac = "sha256=" + createHmac("sha256", signingKey).update(timestamp + "." + signedBody).digest("hex");
    const res = await realFetch(origin + path, { method: "POST", body: raw, headers: {
      "Content-Type": contentType, "X-SePay-Timestamp": timestamp,
      ...(signature !== null && { "X-SePay-Signature": signature ?? hmac }),
    } });
    assert.equal(res.headers.get("cache-control"), "no-store");
    return { status: res.status, body: await res.json() };
  }
  const paid = async (id, status) => assert.equal(expect(await read(id, "status"), 200).payment_status, status);
  const receipt = async (id, environment = "TEST") => (await admin.execute(`SELECT ket_qua, ma_ly_do, so_lan_nhan, dau_vet_xung_dot,
    CAST(webhook_id AS CHAR) AS id, CAST(ma_yeu_cau AS CHAR) AS request_id, ma_chuyen_khoan, ma_merchant,
    pham_vi_nhan, HEX(dau_vet_bang_chung) AS digest
    FROM giao_dich_sepay WHERE webhook_id=CAST(? AS UNSIGNED) AND moi_truong=? AND ma_merchant=?`,
  [id, environment, process.env.SEPAY_MERCHANT]))[0][0];
  await check("54-01", "disabled or missing secret, malformed signature, raw bytes, timestamp and media guards", async () => {
    const { payload } = await transfer();
    const raw = encode(payload);
    delete process.env.SEPAY_WEBHOOK_SECRET;
    const oldNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try { expect(await send(raw), 503); }
    finally { process.env.NODE_ENV = oldNodeEnv; process.env.SEPAY_WEBHOOK_SECRET = secret; }
    process.env.SEPAY_WEBHOOK_ENABLED = "false";
    try { expect(await send(raw), 503); }
    finally { process.env.SEPAY_WEBHOOK_ENABLED = "true"; }
    for (const params of [{ signingKey: "wrong" }, { signature: null }, { signature: "sha256=00" },
      { signedBody: encode(payload, 2) }, { timestamp: "wrong" }, { timestamp: "1000000000" }]) expect(await send(raw, params), 401);
    expect(await send(raw, { contentType: "text/plain" }), 415);
    expect(await send("{"), 400);
    expect(await send(raw.replace('"id":', '"id":12,"id":')), 400);
    expect(await send(" ".repeat(66000)), 413);
    assert.equal(await receipt(payload.id), undefined);
  });
  await check("54-02", "lossless validation, matching, review and valid later settlement", async () => {
    const { orderData, payload } = await transfer();
    for (const [change, reason] of [[{ accountNumber: "9999999999" }, "RECEIVER_MISMATCH"],
      [{ gateway: "OTHER" }, "RECEIVER_MISMATCH"], [{ content: payload.code + " EVA" + "A".repeat(20) }, "CODE_MEMO_MISMATCH"],
      [{ code: null, content: "" }, "CODE_MISSING"], [{ transferAmount: "212999" }, "AMOUNT_UNDER"],
      [{ transferAmount: "213001" }, "AMOUNT_OVER"], [{ transferType: "out" }, "OUTBOUND"]]) {
      const id = (sequence++).toString();
      expect(await send(encode({ ...payload, ...change, id })), 200);
      assert.equal((await receipt(id)).ma_ly_do, reason);
    }
    for (const changed of [{ transferAmount: "213000.001" }, { id: "18446744073709551616" },
      { transferAmount: "18446744073709551616" }, { transactionDate: "2026-02-30 05:00:00" }]) {
      expect(await send(encode({ ...payload, ...changed })), 400);
    }
    await paid(orderData.ma_dh, "PENDING");
    const withoutOrder = "EVA" + "9".repeat(20);
    const unmatched = { ...payload, id: (sequence++).toString(), code: withoutOrder, content: withoutOrder };
    expect(await send(encode(unmatched)), 200);
    assert.equal((await receipt(unmatched.id)).ma_ly_do, "ORDER_NOT_FOUND");
    process.env.SEPAY_MODE = "LIVE";
    try {
      expect(await send(encode(payload)), 200);
      await paid(orderData.ma_dh, "PENDING");
      assert.equal(await receipt(payload.id), undefined);
    } finally { process.env.SEPAY_MODE = "MOCK"; }
    const before = await state();
    const orderSnapshot = () => admin.execute(`SELECT ma_dh, tong_tien, phi_van_chuyen, shipping_quote_snapshot
      FROM don_hang WHERE ma_dh=CAST(? AS UNSIGNED)`, [orderData.ma_dh]).then(result => result[0]);
    const beforeSnapshot = await orderSnapshot();
    assert.deepEqual((await send(encode(payload, 2))).body, { success: true });
    const data = expect(await read(orderData.ma_dh, "status"), 200);
    assert.equal(data.payment_status, "PAID");
    assert.equal(data.order_status, "PENDING");
    assert.equal((await receipt(payload.id)).id, payload.id);
    assert.deepEqual(await state(), before);
    assert.deepEqual(await orderSnapshot(), beforeSnapshot);
    expect(await send(encode(payload)), 200);
    expect(await send(encode({ ...payload, transferAmount: "213010" })), 200);
    const original = await receipt(payload.id);
    assert.equal(original.ket_qua, "APPLIED");
    assert.equal(original.so_lan_nhan, 3);
    assert.ok(original.dau_vet_xung_dot);
  });
  await check("54-03", "concurrent delivery and distinct transfers settle at most one receipt", async () => {
    const { orderData, payload } = await transfer();
    const other = { ...payload, id: (sequence++).toString() };
    const results = await Promise.all([send(encode(payload)), send(encode(payload)), send(encode(other))]);
    for (const result of results) expect(result, 200);
    await paid(orderData.ma_dh, "PAID");
    assert.deepEqual([(await receipt(payload.id)).ket_qua, (await receipt(other.id)).ket_qua].sort(), ["APPLIED", "REVIEW"]);
    assert.equal((await receipt(payload.id)).so_lan_nhan, 2);
  });
  await check("54-04", "late delivery, ambiguous boundary and cancelled order", async () => {
    for (const scenario of ["late", "boundary", "expired-bank-time", "cancelled"]) {
      const { orderData, payload } = await transfer();
      const id = orderData.payment.request_id;
      if (scenario !== "cancelled") {
        await admin.execute(`UPDATE yeu_cau_thanh_toan SET tao_luc=CAST(? AS DATETIME(6)) - INTERVAL 7 HOUR
          - INTERVAL 15 MINUTE + INTERVAL ? MICROSECOND, het_han_luc=tao_luc+INTERVAL 15 MINUTE,
          thu_lai_sau=het_han_luc, cap_nhat_luc=tao_luc WHERE ma_yeu_cau=CAST(? AS UNSIGNED)`,
        [payload.transactionDate, { late: 2000000, boundary: 500000, "expired-bank-time": 0 }[scenario], id]);
      } else {
        await admin.execute("UPDATE don_hang SET trang_thai='CANCELLED' WHERE ma_dh=CAST(? AS UNSIGNED)", [orderData.ma_dh]);
      }
      expect(await send(encode(payload)), 200);
      await paid(orderData.ma_dh, scenario === "late" ? "PAID" : "PENDING");
      assert.equal((await receipt(payload.id)).ma_ly_do,
        { late: null, boundary: "PAYMENT_TIME_UNCERTAIN", "expired-bank-time": "PAYMENT_OUTSIDE_WINDOW", cancelled: "ORDER_CLOSED" }[scenario]);
    }
  });
  await check("54-05", "payment or ledger exceptions rollback and lost commit acknowledgement retries safely", async () => {
    for (const stage of ["ledger", "payment", "ack"]) {
      const { orderData, payload } = await transfer();
      await withConnectionFault(async (_conn, method, args, execute) => {
        if (method === "execute" && ((stage === "ledger" && args[0].includes("INSERT INTO giao_dich_sepay"))
          || (stage === "payment" && args[0].includes("UPDATE thanh_toan")))) throw new Error("fixture write failure");
        const result = await execute();
        if (stage === "ack" && method === "commit") throw new Error("fixture commit acknowledgement lost");
        return result;
      }, async () => expect(await send(encode(payload)), 503));
      await paid(orderData.ma_dh, stage === "ack" ? "PAID" : "PENDING");
      expect(await send(encode(payload)), 200);
      await paid(orderData.ma_dh, "PAID");
    }
  });
  await check("54-06", "ACK waits for COMMIT and Admin must confirm after verified payment", async () => {
    const { orderData, payload } = await transfer();
    const target = `/api/orders/${orderData.ma_dh}/status`;
    const adminStatus = () => request(target, { owner: "1", role: "ADMIN", method: "PATCH", body: { trang_thai: "CONFIRMED" } });
    const commitReached = Promise.withResolvers();
    const release = Promise.withResolvers();
    await withConnectionFault(async (_conn, method, _args, execute) => {
      if (method === "commit") { commitReached.resolve(); await release.promise; }
      return execute();
    }, async () => {
      let ack = false;
      const response = send(encode(payload)).finally(() => { ack = true; });
      try {
        await Promise.race([commitReached.promise, response.then(() => { throw new Error("Webhook returned before commit"); })]);
        assert.equal(ack, false);
        await paid(orderData.ma_dh, "PENDING");
        expect(await adminStatus(), 409, "BANKING_NOT_VERIFIED");
      } finally { release.resolve(); }
      expect(await response, 200);
    });
    expect(await adminStatus(), 200);
    const statusRead = () => read(orderData.ma_dh, "status");
    assert.equal(expect(await statusRead(), 200).display_status, "PAID");
    const [[storedPayment]] = await admin.execute(
      "SELECT ma_giao_dich FROM thanh_toan WHERE ma_dh=CAST(? AS UNSIGNED)", [orderData.ma_dh],
    );
    try {
      await admin.execute("UPDATE thanh_toan SET ma_giao_dich=? WHERE ma_dh=CAST(? AS UNSIGNED)",
        ["fixture-inconsistent-reference", orderData.ma_dh]);
      const inconsistent = expect(await statusRead(), 200);
      assert.equal(inconsistent.display_status, "UNDER_REVIEW");
      assert.equal(inconsistent.has_payment_review, true);
      assert.equal(inconsistent.paid_at, null);
      assert.equal(expect(await read(orderData.ma_dh, "request"), 200).instructions, null);
      expect(await request(target, { owner: "1", role: "ADMIN", method: "PATCH", body: { trang_thai: "PACKING" } }),
        409, "BANKING_NOT_VERIFIED");
    } finally {
      await admin.execute("UPDATE thanh_toan SET ma_giao_dich=? WHERE ma_dh=CAST(? AS UNSIGNED)",
        [storedPayment.ma_giao_dich, orderData.ma_dh]);
    }
    assert.equal(expect(await statusRead(), 200).display_status, "PAID");
    const other = await transfer();
    expect(await send(encode({ ...other.payload, id: payload.id })), 200);
    await paid(other.orderData.ma_dh, "PENDING");
    assert.ok((await receipt(payload.id)).dau_vet_xung_dot);
  });
  await check("54-07", "fresh backend process ACKs persisted receipt after lost HTTP response", async () => {
    const { orderData, payload } = await transfer();
    const raw = encode(payload);
    dropResponse = true;
    await assert.rejects(() => send(raw), { name: "TypeError" });
    const script = `
      import assert from 'node:assert/strict';
      import {createHmac} from 'node:crypto';
      import {once} from 'node:events';
      import {createServer} from 'node:http';
      assert.match(process.env.DB_NAME, /^eva_sepay_[a-f0-9]{32}$/);
      assert.notEqual(process.env.DB_PORT, '3306');
      assert.equal(process.env.DB_HOST, '127.0.0.1');
      const raw = Buffer.from(process.argv[1], 'base64');
      const {default:app} = await import('./server/src/app.js');
      const {default:pool} = await import('./server/src/config/database.js');
      const server = createServer(app).listen(0, '127.0.0.1');
      await once(server, 'listening');
      try {
        const ts = String(Math.floor(Date.now()/1000));
        const signature = 'sha256=' + createHmac('sha256',process.env.SEPAY_WEBHOOK_SECRET).update(ts+'.').update(raw).digest('hex');
        const response = await fetch('http://127.0.0.1:'+server.address().port+'/api/payment/sepay/webhook',
          {method:'POST', headers:{'Content-Type':'application/json','X-SePay-Timestamp':ts,'X-SePay-Signature':signature}, body:raw});
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {success:true});
      } finally { server.closeAllConnections(); server.close(); await pool.end(); }
    `;
    await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script, Buffer.from(raw).toString("base64")],
      { cwd: new URL("../../", import.meta.url), windowsHide: true, timeout: 12000 });
    assert.equal((await receipt(payload.id)).so_lan_nhan, 2);
    await paid(orderData.ma_dh, "PAID");
  });

  Object.assign(process.env, {
    SEPAY_MODE: "LIVE", SEPAY_MERCHANT: "EVA_LIVE_FIXTURE", SEPAY_BANK_CODE: "ICB",
    SEPAY_BANK_NAME: "Synthetic VietinBank", SEPAY_MEMO_PREFIX: "SEVQR", SEPAY_WEBHOOK_GATEWAY: "VietinBank",
  });
  await admin.execute("UPDATE san_pham SET gia=? WHERE ma_sp=1", ["210563.00"]);
  const live = async () => {
    const { orderData, payload } = await transfer();
    assert.equal(payload.transferAmount, "349900");
    return { orderData, payload: { ...payload, subAccount: null, content: `CTG123456789. SEVQR ${payload.code}`,
      referenceCode: "LIVE_FIXTURE_349900" } };
  };
  const liveReceipt = id => receipt(id, "LIVE");
  try {
    await check("LIVE-01", "non-string or malformed virtual accounts are rejected before writing a receipt", async () => {
      const { orderData, payload } = await live();
      for (const subAccount of [false, 0, [], {}, " ", "Á", "A".repeat(33)]) {
        expect(await send(encode({ ...payload, subAccount })), 400, "SEPAY_PAYLOAD_INVALID");
      }
      assert.equal(await liveReceipt(payload.id), undefined);
      await paid(orderData.ma_dh, "PENDING");
    });

    await check("LIVE-02", "VietinBank with null fields is accepted for searchable review and never settles an order", async () => {
      const { orderData, payload } = await live();
      const raw = encode({ ...payload, code: null });
      expect(await send(raw, { signedBody: encode(payload) }), 401, "SEPAY_SIGNATURE_INVALID");
      assert.equal(await liveReceipt(payload.id), undefined);
      assert.deepEqual((await send(raw)).body, { success: true });
      const saved = await liveReceipt(payload.id);
      assert.equal(saved.ket_qua, "REVIEW");
      assert.equal(saved.ma_ly_do, "CODE_MEMO_MISMATCH");
      assert.equal(saved.ma_chuyen_khoan, payload.code);
      assert.equal(saved.request_id, null);
      assert.equal(saved.ma_merchant, "EVA_LIVE_FIXTURE");
      assert.ok(saved.pham_vi_nhan);
      const query = new URLSearchParams({ q: payload.code, outcome: "REVIEW" });
      const ledgerPath = "/api/admin/payments/sepay/review?" + query;
      expect(await request(ledgerPath), 403);
      const ledger = expect(await request(ledgerPath, { owner: "1", role: "ADMIN" }), 200);
      assert.equal(ledger.items.length, 1);
      const [item] = ledger.items;
      assert.equal(item.transfer_code, payload.code);
      assert.equal(item.candidate_order_id, null);
      assert.equal(item.amount_vnd, "349900.00");
      assert.equal(item.transaction_at, new Date(payload.transactionDate.replace(" ", "T") + "+07:00").toISOString().replace(".000Z", "Z"));
      assert.ok(!JSON.stringify(item).includes("CTG123456789"));
      const status = expect(await read(orderData.ma_dh, "status"), 200);
      assert.deepEqual([status.payment_status, status.request_status, status.order_status], ["PENDING", "OPEN", "PENDING"]);
    });

    await check("LIVE-03", "a confirmed code with null subAccount settles once across concurrent and distinct events", async () => {
      const { orderData, payload } = await live();
      const other = { ...payload, id: (sequence++).toString(), referenceCode: "LIVE_OTHER_FIXTURE" };
      for (const result of await Promise.all([send(encode(payload)), send(encode(payload)), send(encode(other))])) {
        expect(result, 200);
      }
      const rows = [await liveReceipt(payload.id), await liveReceipt(other.id)];
      assert.deepEqual(rows.map(row => row.ket_qua).sort(), ["APPLIED", "REVIEW"]);
      assert.equal(rows.find(row => row.ket_qua === "REVIEW").ma_ly_do, "ALREADY_SETTLED");
      assert.equal(rows[0].so_lan_nhan, 2);
      assert.equal(rows[0].dau_vet_xung_dot, null);
      await paid(orderData.ma_dh, "PAID");
    });

    await check("LIVE-04", "wrong codes, competing memo codes, missing prefix and receiver mismatches stay in review", async () => {
      const { orderData, payload } = await live();
      const otherCode = "EVA" + "A".repeat(20);
      for (const [change, reason] of [
        [{ code: otherCode }, "CODE_MEMO_MISMATCH"],
        [{ content: payload.content + " " + otherCode }, "CODE_MEMO_MISMATCH"],
        [{ content: payload.content + " " + otherCode, code: null }, "CODE_MEMO_MISMATCH"],
        [{ content: payload.code, code: null }, "CODE_MEMO_MISMATCH"],
        [{ accountNumber: "9999999999", code: null }, "RECEIVER_MISMATCH"],
        [{ gateway: "OTHER", code: null }, "RECEIVER_MISMATCH"],
        [{ subAccount: "VA123", code: null }, "RECEIVER_MISMATCH"],
      ]) {
        const id = (sequence++).toString();
        expect(await send(encode({ ...payload, ...change, id })), 200);
        const row = await liveReceipt(id);
        assert.equal(row.ket_qua, "REVIEW");
        assert.equal(row.ma_ly_do, reason);
        assert.equal(row.ma_chuyen_khoan, null);
        assert.equal(row.request_id, null);
      }
      await paid(orderData.ma_dh, "PENDING");
    });

    await check("LIVE-05", "old empty and omitted subAccount have the original fingerprint and dedupe with null", async () => {
      const { orderData, payload } = await live();
      const old = { ...payload, subAccount: "" };
      const bankTime = new Date(old.transactionDate.replace(" ", "T") + "+07:00").toISOString().slice(0, 19).replace("T", " ");
      const oldDigest = (id, subAccount) => createHash("sha256").update(JSON.stringify([
        id, old.transferAmount, bankTime, old.transferType, old.gateway.toUpperCase(), old.accountNumber,
        subAccount, old.referenceCode, old.code, old.content,
      ])).digest("hex").toUpperCase();
      for (const subAccount of ["", undefined, null]) {
        expect(await send(encode({ ...payload, subAccount }, 2)), 200);
      }
      const existing = await liveReceipt(payload.id);
      assert.equal(existing.ket_qua, "APPLIED");
      assert.equal(existing.so_lan_nhan, 3);
      assert.equal(existing.digest, oldDigest(old.id, ""));
      assert.equal(existing.dau_vet_xung_dot, null);

      const id = (sequence++).toString();
      const virtualAccount = payload.accountNumber;
      expect(await send(encode({ ...old, id, subAccount: virtualAccount })), 200);
      assert.equal((await liveReceipt(id)).digest, oldDigest(id, virtualAccount));
      await paid(orderData.ma_dh, "PAID");
    });

    await check("LIVE-06", "replaying a memo-only receipt with a corrected code flags conflict without applying it", async () => {
      const { orderData, payload } = await live();
      expect(await send(encode({ ...payload, code: null })), 200);
      const original = await liveReceipt(payload.id);
      expect(await send(encode({ ...payload, code: null, subAccount: "" })), 200);
      assert.equal((await liveReceipt(payload.id)).dau_vet_xung_dot, null);
      expect(await send(encode(payload)), 200);
      const replay = await liveReceipt(payload.id);
      assert.equal(replay.ket_qua, "REVIEW");
      assert.equal(replay.digest, original.digest);
      assert.equal(replay.so_lan_nhan, 3);
      assert.ok(replay.dau_vet_xung_dot);
      await paid(orderData.ma_dh, "PENDING");
    });

    await check("LIVE-07", "an in-window bank transfer arriving after actual order expiry remains in review", async () => {
      const { orderData, payload } = await live();
      const id = orderData.payment.request_id;
      const { expireBankingOrder } = await import("../src/services/order.service.js");
      await admin.execute(`UPDATE yeu_cau_thanh_toan SET
        tao_luc=CAST(? AS DATETIME(6)) - INTERVAL 7 HOUR - INTERVAL 885 SECOND,
        het_han_luc=tao_luc+INTERVAL 15 MINUTE, thu_lai_sau=het_han_luc, cap_nhat_luc=tao_luc
        WHERE ma_yeu_cau=CAST(? AS UNSIGNED)`, [payload.transactionDate, id]);
      assert.ok(await expireBankingOrder(orderData.ma_dh, id));
      const before = await state();
      const memoOnly = { ...payload, code: null };
      const exact = { ...payload, id: (sequence++).toString() };
      for (const [delivered, reason] of [[memoOnly, "CODE_MEMO_MISMATCH"], [exact, "ORDER_CLOSED"]]) {
        expect(await send(encode(delivered)), 200);
        const row = await liveReceipt(delivered.id);
        assert.equal(row.ket_qua, "REVIEW");
        assert.equal(row.ma_ly_do, reason);
        assert.equal(row.ma_chuyen_khoan, payload.code);
      }
      const status = expect(await read(orderData.ma_dh, "request"), 200);
      assert.deepEqual([status.order_status, status.payment_status, status.request_status, status.instructions],
        ["CANCELLED", "FAILED", "EXPIRED", null]);
      assert.deepEqual(await state(), before);
    });

    await check("LIVE-08", "an exact code with an out-of-window bank time never settles an open request", async () => {
      const { orderData, payload } = await live();
      await admin.execute(`UPDATE yeu_cau_thanh_toan SET tao_luc=CAST(? AS DATETIME(6)) - INTERVAL 7 HOUR - INTERVAL 15 MINUTE,
        het_han_luc=tao_luc+INTERVAL 15 MINUTE, thu_lai_sau=het_han_luc, cap_nhat_luc=tao_luc
        WHERE ma_yeu_cau=CAST(? AS UNSIGNED)`, [payload.transactionDate, orderData.payment.request_id]);
      expect(await send(encode(payload)), 200);
      assert.equal((await liveReceipt(payload.id)).ma_ly_do, "PAYMENT_OUTSIDE_WINDOW");
      await paid(orderData.ma_dh, "PENDING");
      assert.deepEqual(unexpected, []);
    });

    await check("LIVE-09", "an exact code still requires the original merchant, environment, prefix and amount", async () => {
      const { orderData, payload } = await live();
      const originalMerchant = process.env.SEPAY_MERCHANT;
      try {
        process.env.SEPAY_MERCHANT = "EVA_OTHER_FIXTURE";
        expect(await send(encode(payload)), 200);
        assert.equal((await liveReceipt(payload.id)).ma_ly_do, "ORDER_NOT_FOUND");
      } finally { process.env.SEPAY_MERCHANT = originalMerchant; }
      try {
        process.env.SEPAY_MODE = "TEST";
        expect(await send(encode(payload)), 200);
        assert.equal((await receipt(payload.id)).ma_ly_do, "ORDER_NOT_FOUND");
      } finally { process.env.SEPAY_MODE = "LIVE"; }
      assert.equal(await liveReceipt(payload.id), undefined);
      for (const [change, reason] of [[{ content: payload.code }, "CODE_MEMO_MISMATCH"],
        [{ transferAmount: "349899" }, "AMOUNT_UNDER"], [{ transferAmount: "349901" }, "AMOUNT_OVER"]]) {
        const id = (sequence++).toString();
        expect(await send(encode({ ...payload, ...change, id })), 200);
        assert.equal((await liveReceipt(id)).ma_ly_do, reason);
      }
      await paid(orderData.ma_dh, "PENDING");
      expect(await send(encode(payload)), 200);
      assert.equal((await liveReceipt(payload.id)).ket_qua, "APPLIED");
      await paid(orderData.ma_dh, "PAID");
    });
  } finally {
    Object.assign(process.env, profile);
    await admin.execute("UPDATE san_pham SET gia=? WHERE ma_sp=1", ["125000.00"]);
  }
}

async function runCheckoutInventoryCases() {
  const fixture = await import("../test/fixtures/checkout-inventory-cases.js");
  await fixture.run({ admin, check, drop: () => { dropResponse = true; }, expect, ids, origin, order, quote, request, state, withConnectionFault,
    async startWorker() {
      const worker = fork(new URL("../test/fixtures/checkout-worker.mjs", import.meta.url), [join(directory, "mysql")], { windowsHide: true });
      const exit = once(worker, "exit");
      let workerPort;
      try {
        workerPort = await Promise.race([once(worker, "message").then(([port]) => port), exit.then(() => { throw Error("Checkout worker stopped during startup"); })]);
      } catch (error) { if (worker.connected) worker.kill(); await exit; throw error; }
      return { origin: `http://${host}:${workerPort}`, async stop() { if (worker.connected) worker.send("stop"); await exit; } };
    },
  });
}

try {
  await startFixture();
  await runCases();
  if (process.argv.includes("--webhook")) await runWebhookCases();
  if (process.argv.includes("--group-4")) await runCheckoutInventoryCases();
} catch (error) {
  process.exitCode = 1;
  if (!failed) console.error("Fixture preparation or migration failed", error.message);
} finally {
  if (http?.listening) {
    http.closeAllConnections();
    await new Promise(resolve => http.close(resolve));
  }
  await pool?.end();
  if (safeFixture) await admin.query("SHUTDOWN").catch(() => {});
  await admin?.end().catch(() => {});
  if (engine) {
    if (!safeFixture && engine.exitCode === null && engine.signalCode === null) engine.kill();
    await engineExit;
  }
  if (directory) {
    const temporary = await realpath(tmpdir());
    const resolved = await realpath(directory);
    assert.ok(resolved === directory && resolved.startsWith(temporary + sep) && resolved.startsWith(join(temporary, "eva-sepay-backend-")));
    await rm(resolved, { recursive: true, maxRetries: 5, retryDelay: 150 });
  }
  console.log(`ISOLATED_MYSQL=${safeFixture} PORT=${port} PASSED=${passed} FAILED=${failed} UNEXPECTED_OUTBOUND=${unexpected.length}`);
}

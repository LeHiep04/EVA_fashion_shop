import assert from "node:assert/strict";
import { execFile, fork, spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, realpath, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import mysql from "mysql2/promise";
import { configureFixtureMfa, fixtureAdminLogin, fixtureCustomerSession, fixtureMfaRequest } from "../test/fixtures/admin-mfa.js";

const realFetch = globalThis.fetch;
const address = "127.0.0.1";
const workerMode = process.argv[2] === "--worker";
const database = workerMode ? process.env.DB_NAME : `eva_shipment_${randomUUID().replaceAll("-", "")}`;
const fixtureUser = "eva_fixture_runner";
const stage = "https://dev-online-gateway.ghn.vn";
const production = "https://online-gateway.ghn.vn";
const token = "fixture-ghn-token";
const productionToken = "fixture-ghn-production-token";
const productionShop = 902;
const secret = "fixture-shipment-jwt";
const contact = { nguoi_nhan: "Synthetic Recipient", so_dien_thoai: "0900000001", dia_chi_chi_tiet: "10 Synthetic Street" };
const receiver = { ...contact, tinh_thanh: "Fixture Province", quan_huyen: "Fixture District", phuong_xa: "Fixture Ward",
  ghn_address_version: 1, ghn_province_id: 202, ghn_district_id: 1452, ghn_ward_code: "21012", ghn_ward_id_v2: null };
const quote = { environment: "STAGING", provider: "GHN", service_id: 53320, service_type_id: 2, fee: 23000,
  pickup: { shop_id: 888, district_id: 1452, ward_code: "21012" },
  parcel: { quantity: 2, weight: 800, length: 30, width: 25, height: 15, insurance_value: 180000 } };
const shipmentEnv = {
  GHN_TOKEN: token, GHN_SHOP_ID: "888", GHN_API_URL: stage + "/shiip/public-api", GHN_SHIPMENT_ENABLED: "true",
  GHN_ENVIRONMENT: "STAGING", GHN_PRODUCTION_ENABLED: "false", GHN_PRODUCTION_WRITE_ENABLED: "false",
  GHN_FROM_DISTRICT_ID: "1452", GHN_FROM_WARD_CODE: "21012", GHN_SHIPMENT_FROM_PROVINCE_ID: "202",
  GHN_SHIPMENT_FROM_NAME: "Fixture Sender", GHN_SHIPMENT_FROM_PHONE: "0900000002",
  GHN_SHIPMENT_FROM_ADDRESS: "20 Synthetic Street", GHN_SHIPMENT_FROM_PROVINCE_NAME: "Fixture Province",
  GHN_SHIPMENT_FROM_DISTRICT_NAME: "Fixture District", GHN_SHIPMENT_FROM_WARD_NAME: "Fixture Ward",
  GHN_SHIPMENT_REQUIRED_NOTE: "KHONGCHOXEMHANG", JWT_SECRET: secret, GEMINI_API_KEY: "fixture-only",
};

async function listen(server) {
  server.listen(0, address);
  await once(server, "listening");
  return server.address().port;
}

async function close(server) {
  if (!server?.listening) return;
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}

async function backend(mockPort, expectedDataDir) {
  assert.ok(Number.isInteger(mockPort) && mockPort > 1024 && mockPort !== 3306);
  assert.equal(process.env.DB_HOST, address);
  const targetPort = Number(process.env.DB_PORT);
  assert.ok(Number.isInteger(targetPort) && targetPort > 1024 && targetPort !== 3306);
  assert.match(database, /^eva_shipment_[a-f0-9]{32}$/);
  assert.equal(process.env.DB_USER, fixtureUser);
  assert.ok(/^fixture_[a-f0-9]{32}$/.test(process.env.DB_PASSWORD || ""), "Unexpected fixture database credentials");
  assert.ok(process.env.GHN_API_URL === shipmentEnv.GHN_API_URL && process.env.GHN_TOKEN === token
    && process.env.JWT_SECRET === secret, "Unexpected fixture API credentials");
  const connection = await mysql.createConnection({ host: address, port: targetPort, user: fixtureUser,
    password: process.env.DB_PASSWORD, database, connectTimeout: 1000 });
  try {
    const [[identity]] = await connection.query("SELECT @@port AS port, @@datadir AS datadir, DATABASE() AS db");
    assert.equal(Number(identity.port), targetPort);
    assert.equal(await realpath(identity.datadir), await realpath(expectedDataDir));
    assert.equal(identity.db, database);
  } finally {
    await connection.end();
  }
  globalThis.fetch = (input, options) => {
    const url = new URL(input);
    assert.ok(url.origin === stage || url.origin === production, "Unexpected external URL");
    const headers = new Headers(options?.headers);
    assert.equal(headers.get("Token") === (url.origin === stage ? token : productionToken), true, "Unexpected fixture token");
    headers.set("X-Fixture-Environment", url.origin === stage ? "STAGING" : "PRODUCTION");
    return realFetch(`http://${address}:${mockPort}${url.pathname}${url.search}`, { ...options, headers });
  };
  const { default: app } = await import("../src/app.js");
  const { default: pool } = await import("../src/config/database.js");
  const server = createServer(app);
  const port = await listen(server);
  return { server, pool, port };
}

function makeGhnMock() {
  let mode = "normal";
  const creates = [];
  const reads = [];
  const cancels = [];
  const fees = [];
  const stored = new Map();
  const productionRequests = [];
  let detailOverrides;
  let held;
  const server = createServer(async (req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const ok = (data) => reply(200, { code: 200, data });
    try {
      const url = new URL(req.url, stage);
      const path = url.pathname.replace("/shiip/public-api", "");
      const live = req.headers["x-fixture-environment"] === "PRODUCTION";
      const shopId = live ? productionShop : 888;
      assert.equal(req.headers.token === (live ? productionToken : token), true);
      const productionRequest = live ? { path, query: Object.fromEntries(url.searchParams) } : null;
      if (productionRequest) productionRequests.push(productionRequest);
      if (path === "/v2/shop/all") {
        assert.equal(req.method, "GET");
        assert.ok(live && !req.headers.shopid);
        if (mode === "production-shop-missing") return ok({ shops: [], last_offset: null });
        if (mode === "production-shop-paginated" && url.searchParams.get("offset") === "0") {
          return ok({ shops: [{ _id: 901, status: 1 }], last_offset: 901 });
        }
        return ok({ shops: [{ _id: productionShop, status: mode === "production-shop-inactive" ? 0 : 1,
          address: mode === "production-shop-wrong-address" ? "Another pickup address"
            : "20 Synthetic Street, Fixture Ward, Fixture Province",
          district_id: 1452, ward_code: mode === "production-shop-wrong-ward" ? "21013" : "21012" }],
        last_offset: productionShop });
      }
      assert.equal(req.headers.shopid, String(shopId));
      if (path === "/v2/switch-status/cancel") {
        assert.equal(req.method, "POST");
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const payload = JSON.parse(raw);
        const [orderCode] = payload.order_codes;
        assert.deepEqual(payload, { order_codes: [orderCode] });
        cancels.push(orderCode);
        const detail = [...stored.values()].find(row => row.shop_id === shopId && row.order_code === orderCode);
        assert.ok(detail);
        if (mode === "cancel-timeout-before") return;
        if (mode === "cancel-false" || mode === "cancel-false-unverified") {
          if (mode === "cancel-false-unverified") mode = "wrong-reference";
          return ok([{ order_code: orderCode, result: false, message: contact.nguoi_nhan }]);
        }
        if (mode === "cancel-wrong") return ok([{ order_code: "FXOTHER", result: true }]);
        if (mode === "cancel-missing") return ok([]);
        if (mode !== "cancel-delayed") detail.status = "cancel";
        if (mode === "cancel-empty-reference") detail.client_order_code = "";
        if (mode === "cancel-timeout-after") return;
        return ok([{ order_code: orderCode, result: true }]);
      }
      const quotePaths = ["/v2/shipping-order/available-services", "/v2/shipping-order/fee", "/v2/shipping-order/leadtime"];
      if (quotePaths.includes(path)) {
        assert.equal(req.method, "POST");
        if (live) {
          let raw = "";
          for await (const chunk of req) raw += chunk;
          productionRequest.payload = JSON.parse(raw);
        } else req.resume();
        if (mode === "production-quote-unavailable") return reply(503, { code: 503, data: null });
        if (path.endsWith("/available-services")) return ok([{ service_id: 53320, service_type_id: 2 }]);
        if (path.endsWith("/fee")) return ok({ total: 23000 });
        return ok({ leadtime: Date.parse("2026-12-05T11:00:00Z") / 1000 });
      }
      if (!path.endsWith("/create")) assert.equal(req.method, "GET");
      if (path === "/master-data/province") {
        if (mode === "hold-pickup") return;
        return ok([{ ProvinceID: 202, ProvinceName: "Fixture Province" }]);
      }
      if (path === "/master-data/district") return ok([{ DistrictID: 1452, DistrictName: "Fixture District" }]);
      if (path === "/master-data/ward") return ok([{ WardCode: "21012", WardName: "Fixture Ward" }]);
      if (path === "/v3/master-data/province/all") return ok([{ _id: 202, name: "Fixture Province", type: "province", parent_id: 1, status: 1 }]);
      if (path === "/v3/master-data/ward/all-by-province-id") return ok([{ _id: 1003509, name: "Fixture Ward", type: "ward", parent_id: 202, status: 1 }]);
      if (path === "/v2/shipping-order/create") {
        assert.equal(req.method, "POST");
        let json = "";
        for await (const chunk of req) json += chunk;
        const payload = JSON.parse(json);
        creates.push(payload);
        if (mode === "timeout-before") return;
        if (mode === "unavailable") return reply(503, { code: 503, data: null });
        if (mode === "duplicate") return reply(400, { code: 400, data: null, code_message: "DUPLICATE_CLIENT_ORDER_CODE" });

        const details = {
          order_code: `FXGHN${creates.length}`, client_order_code: payload.client_order_code, shop_id: shopId,
          status: "ready_to_pick", payment_type_id: payload.payment_type_id, cod_amount: payload.cod_amount,
          created_date: "2026-12-04T09:00:00.025Z", leadtime: "2026-12-05T18:00:00+07:00",
          to_name: contact.nguoi_nhan, to_phone: contact.so_dien_thoai,
        };
        stored.set(payload.client_order_code, details);
        if (mode === "rejected") return reply(400, { code: 400, data: null, code_message: "PHONE_INVALID", message: JSON.stringify(contact) });
        if (mode === "timeout-after") return;
        if (mode === "hold-create") {
          held = () => ok({ order_code: details.order_code, total_fee: 21000 });
          return;
        }
        if (mode === "invalid") return ok({ total_fee: 21000 });
        if (mode === "bad-eta") return ok({ order_code: details.order_code, expected_delivery_time: "2026-02-31T00:00:00Z" });
        if (mode === "wrong-create-code") return ok({ order_code: "FXOTHER", total_fee: 21000 });
        return ok({ order_code: details.order_code, total_fee: 21000,
          expected_delivery_time: details.leadtime, to_name: contact.nguoi_nhan, token: live ? productionToken : token });
      }

      if (path === "/v2/shipping-order/soc") {
        const orderCode = url.searchParams.get("order_code");
        fees.push(orderCode);
        if (mode === "fee-unavailable") return reply(503, { code: 503, data: null });
        assert.ok([...stored.values()].some(row => row.shop_id === shopId && row.order_code === orderCode));
        return ok({ order_code: orderCode, detail: { total: 21000 } });
      }

      const byClient = path === "/v2/shipping-order/detail-by-client-code";
      assert.ok(byClient || path === "/v2/shipping-order/detail");
      const code = url.searchParams.get(byClient ? "client_order_code" : "order_code");
      reads.push(code);
      const data = byClient ? stored.get(code) : [...stored.values()].find(row => row.order_code === code);
      if (mode === "read-unavailable") return reply(503, { code: 503, data: null });
      if (!data || data.shop_id !== shopId || mode === "missing") return reply(400, { code: 400, data: null,
        message: "Lỗi gọi API: corev2_tenant_order_detail_by_client_order_code - Đơn hàng không tồn tại" });
      if (mode === "wrong-shop") return ok({ ...data, shop_id: 889 });
      if (mode === "wrong-reference") return ok({ ...data, client_order_code: "EVA-WRONG" });
      if (mode === "wrong-cod") return ok({ ...data, cod_amount: data.cod_amount + 1 });
      if (mode === "cancel-hold-preflight") return;
      if (mode === "hold-detail") {
        const frozen = { ...data };
        held = () => ok(frozen);
        return;
      }
      return ok({ ...data, ...detailOverrides });
    } catch {
      reply(500, { code: 500, message: "MOCK_REQUEST_FAILED" });
    }
  });
  return {
    server, creates, reads, fees, cancels, stored, productionRequests,
    mode(value) { mode = value; },
    overrideDetail(fields) { detailOverrides = fields; },
    release() { assert.ok(held); held(); held = undefined; },
  };
}

async function waitFor(fn, attempts = 100, interval = 50) {
  for (let tries = 0; tries < attempts; tries++) {
    if (await fn()) return;
    await delay(interval);
  }
  throw new Error("FIXTURE_TIMEOUT");
}

let admin, engine, work, dataDir, local, mock, verified = false, port, adminToken;
const children = new Set();

async function shutdownChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const ended = once(child, "exit");
  child.kill();
  await ended;
}

async function startWorker(mockPort, env, fault = "") {
  const child = fork(fileURLToPath(import.meta.url), ["--worker", String(mockPort), dataDir, fault], {
    env: { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP, ...env },
    execArgv: [], windowsHide: true, stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  children.add(child);
  const [workerPort] = await Promise.race([once(child, "message"), once(child, "exit").then(() => { throw new Error("WORKER_EXIT"); })]);
  return { child, port: workerPort };
}

async function setup(executable, ddlPath) {
  const ddl = JSON.parse(await readFile(ddlPath, "utf8"));
  assert.ok(ddl.don_hang?.includes("shipping_quote_snapshot"));
  for (const [table, sql] of Object.entries(ddl)) {
    assert.match(table, /^[a-z][a-z0-9_]+$/);
    assert.ok(sql.startsWith(`CREATE TABLE \`${table}\` `));
  }
  const portReservation = createServer();
  port = await listen(portReservation);
  assert.ok(port > 1024 && port !== 3306);
  work = await mkdtemp(join(await realpath(tmpdir()), "eva-shipment-test-"));
  dataDir = join(work, "mysql");
  await mkdir(dataDir);
  const args = ["--no-defaults", `--datadir=${dataDir}`, "--innodb-buffer-pool-size=64M", "--innodb-redo-log-capacity=32M"];
  try {
    await promisify(execFile)(executable, [...args, "--initialize-insecure"], { windowsHide: true, timeout: 120000 });
  } finally {
    await close(portReservation);
  }
  engine = spawn(executable, [...args, `--port=${port}`, `--bind-address=${address}`, "--mysqlx=OFF", "--skip-log-bin"], {
    windowsHide: true, stdio: "ignore",
  });
  const settings = { host: address, port, user: "root", password: "", connectTimeout: 700, multipleStatements: false };
  await waitFor(async () => {
    if (engine.exitCode !== null) throw new Error("MYSQL_FIXTURE_EXIT");
    try { admin = await mysql.createConnection(settings); } catch { return false; }
    return true;
  }, 300, 200);
  const [[identity]] = await admin.query("SELECT @@port AS port, @@datadir AS datadir");
  assert.equal(Number(identity.port), port);
  assert.equal(await realpath(identity.datadir), await realpath(dataDir));
  verified = true;
  await admin.query(`CREATE DATABASE ${database} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.changeUser({ database });
  const [[selected]] = await admin.query("SELECT DATABASE() AS name");
  assert.equal(selected.name, database);
  const fixturePassword = `fixture_${randomUUID().replaceAll("-", "")}`;
  await admin.query("CREATE USER ?@'localhost' IDENTIFIED BY ?", [fixtureUser, fixturePassword]);
  await admin.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON \`${database}\`.* TO ?@'localhost'`, [fixtureUser]);
  await admin.query("SET SESSION foreign_key_checks = 0");
  for (const sql of Object.values(ddl)) await admin.query(sql);
  await admin.query("SET SESSION foreign_key_checks = 1");
  const seed = [
    "INSERT INTO tai_khoan (ma_tk,email,mat_khau,vai_tro) VALUES (1,'admin@example.invalid','synthetic','ADMIN'),(2,'buyer@example.invalid','synthetic','CUSTOMER')",
    "INSERT INTO khach_hang (ma_kh,ma_tk,ho_ten) VALUES (1,2,'Synthetic Customer')",
    "INSERT INTO danh_muc (ma_dm,ten_dm) VALUES (1,'Fixture Category')",
    "INSERT INTO mau_sac (ma_mau,ten_mau) VALUES (1,'Fixture Color')",
    "INSERT INTO kich_thuoc (ma_size,ten_size) VALUES (1,'Fixture Size')",
    "INSERT INTO san_pham (ma_sp,ma_dm,ten_sp,slug,gia) VALUES (1,1,'Fixture Product','fixture-product',90000)",
    "INSERT INTO bien_the_san_pham (ma_bien_the,ma_sp,ma_mau,ma_size,sku,so_luong_ton) VALUES (1,1,1,1,'FX-1',100)",
    `INSERT INTO voucher (ma_voucher,ma_code,ten_voucher,loai_giam,gia_tri_giam,so_luong,da_su_dung,ngay_bat_dau,ngay_ket_thuc,is_flash_sale) VALUES
     (1,'FLASH','Fixture Flash','PERCENT',20,100,40,NOW()-INTERVAL 1 HOUR,NOW()+INTERVAL 1 HOUR,1),
     (2,'NORMAL','Fixture Voucher','FIXED',10000,100,20,NOW()-INTERVAL 1 HOUR,NOW()+INTERVAL 1 HOUR,0)`,
  ];
  for (const sql of seed) await admin.query(sql);
  const mfaEnv = await configureFixtureMfa(admin, database);
  const env = { ...shipmentEnv, ...mfaEnv, DB_HOST: address, DB_PORT: String(port), DB_USER: fixtureUser, DB_PASSWORD: fixturePassword, DB_NAME: database };
  Object.assign(process.env, env);
  mock = makeGhnMock();
  const mockPort = await listen(mock.server);
  local = await backend(mockPort, dataDir);
  ({ token: adminToken } = await fixtureAdminLogin({ sql: admin, request: fixtureMfaRequest(`http://${address}:${local.port}`, realFetch) }));
  customerToken = await fixtureCustomerSession(admin,2);
  return { env, mockPort };
}

async function order({ id, addressSnapshot = receiver, quoteSnapshot = quote, status = "PACKING", total = "193000.00",
  payment = { phuong_thuc: "COD", trang_thai: "PENDING" } } = {}) {
  const [result] = await admin.query("INSERT INTO don_hang SET ?", {
    ...(id ? { ma_dh: id } : {}),
    ma_kh: 1, ma_voucher: 2, tam_tinh: 180000, tien_giam: 10000, phi_van_chuyen: 23000,
    tong_tien: total, trang_thai: status, da_ghi_nhan_kho_va_luot: 1,
    shipping_address_snapshot: addressSnapshot && JSON.stringify(addressSnapshot),
    shipping_quote_snapshot: quoteSnapshot && JSON.stringify(quoteSnapshot),
  });
  const ma_dh = id ?? result.insertId;
  await admin.query("INSERT INTO chi_tiet_don_hang SET ?", { ma_dh, ma_bien_the: 1, ten_san_pham: "Fixture Product", sku: "FX-1",
    don_gia: 90000, so_luong: 2, thanh_tien: 180000, ma_flash_sale: 1 });
  if (payment) await admin.query("INSERT INTO thanh_toan SET ?", { ma_dh, so_tien: total, ...payment });
  return ma_dh;
}

let customerToken;
const auth = (role) => role === "ADMIN" ? adminToken : customerToken;
async function call(method, path, { target = local.port, role = "ADMIN", prefix = "orders/", body, raw, bearer, key } = {}) {
  const headers = role ? { Authorization: `Bearer ${bearer ?? auth(role)}` } : {};
  if (body !== undefined || raw !== undefined) headers["Content-Type"] = "application/json";
  if (key === undefined && method === "POST" && prefix + path === "checkout" && body?.phuong_thuc !== "BANKING") key = randomUUID();
  if (key !== undefined) headers["Idempotency-Key"] = key;
  const res = await realFetch(`http://${address}:${target}/api/${prefix}${path}`, { method, headers, body: raw ?? JSON.stringify(body) });
  return { status: res.status, data: await res.json(), cache: res.headers.get("cache-control") };
}
const create = (id, options) => call("POST", `${id}/shipments`, options);
const list = (id, options) => call("GET", `${id}/shipments`, options);
const reconcile = (id, shipment, options) => call("POST", `${id}/shipments/${shipment}/reconcile`, options);
const detail = (id, shipment, options) => call("GET", `${id}/shipments/${shipment}`, options);
const cancel = (id, shipment, options = {}) => call("POST", `${id}/shipments/${shipment}/cancel`, {
  body: { cancel_request_id: options.requestId ?? randomUUID() }, ...options,
});
const readAttempt = (id, shipment, requestId, options) =>
  call("GET", `${id}/shipments/${shipment}/cancel-attempts/${requestId}`, options);
const reconcileAttempt = (id, shipment, requestId, options) =>
  call("POST", `${id}/shipments/${shipment}/cancel-attempts/${requestId}/reconcile`, options);
const status = (id, next) => call("PATCH", `${id}/status`, { body: { trang_thai: next } });
const expect = (res, http, code) => {
  assert.equal(res.status, http, `Unexpected HTTP (${res.data.code || "NO_CODE"})`);
  if (code) assert.equal(res.data.code, code);
  return res.data.data;
};
function expectAttempt(res, http, state, code, id) {
  const shipment = expect(res, http);
  const attempt = res.data.cancel_attempt;
  assert.equal(attempt.status, state);
  assert.equal(attempt.result_code, code);
  assert.equal(attempt.ma_van_don, shipment.ma_van_don);
  if (id) assert.equal(attempt.cancel_request_id, id);
  return attempt;
}
const last = async id => expect(await list(id), 200)[0];
const sent = () => mock.creates.at(-1);

async function withEnv(name, value, fn) {
  const before = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  try { return await fn(); } finally {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  }
}

async function withFault(phase, kind, fn) {
  const original = local.pool.getConnection.bind(local.pool);
  let count = 0;
  local.pool.getConnection = async () => {
    const connection = await original();
    if (++count !== phase) return connection;
    return new Proxy(connection, {
      get(target, prop) {
        if (prop === "commit") return async () => {
          if (kind === "lost-ack") await target.commit();
          else await target.rollback();
          throw Object.assign(new Error("Fixture database fault"), { code: "ECONNRESET" });
        };
        return typeof target[prop] === "function" ? target[prop].bind(target) : target[prop];
      },
    });
  };
  try { return await fn(); } finally { local.pool.getConnection = original; }
}

let passed = 0;
let cases = 0;
async function test(id, description, fn) {
  cases++;
  mock.mode("normal");
  mock.overrideDetail(undefined);
  try {
    await fn();
    passed++;
    console.log(`PASS ${id} ${description}`);
  } catch (error) {
    console.error(`FAIL ${id} ${description}`, error.stack?.split("\n").slice(0, 6).join("\n"));
    process.exitCode = 1;
  } finally { mock.mode("normal"); }
}

async function verify({ env, mockPort }) {
  let firstId, firstShipment, unknownId, unknownShipment;
  const stable = {};
  await test("12", "schema missing", async () => {
    const id = await order();
    expect(await create(id), 503, "SHIPMENT_SCHEMA_NOT_READY");
    expect(await list(id), 503, "SHIPMENT_SCHEMA_NOT_READY");
    assert.equal(mock.creates.length, 0);
  });
  const sql = await readFile(new URL("../migrations/008_create_shipments.sql", import.meta.url), "utf8");
  await admin.query(sql.replace(/^\uFEFF/, ""));
  await test("01", "valid shipment and provider fee/ETA", async () => {
    firstId = await order({ status: "CONFIRMED" });
    [[stable.before]] = await admin.query("SELECT * FROM don_hang WHERE ma_dh = ?", [firstId]);
    [stable.inventory] = await admin.query("SELECT so_luong_ton FROM bien_the_san_pham");
    [stable.usage] = await admin.query("SELECT da_su_dung FROM voucher ORDER BY ma_voucher");
    const res = await create(firstId);
    firstShipment = expect(res, 201);
    assert.equal(res.cache, "no-store");
    assert.equal(firstShipment.trang_thai_xu_ly, "CREATED");
    assert.equal(firstShipment.phi_van_chuyen_thuc_te, "21000.00");
    assert.equal(firstShipment.estimated_delivery_at, "2026-12-05T11:00:00Z");
  });
  await test("02", "two-tier address", async () => {
    const id = await order({ addressSnapshot: { ...receiver, ghn_address_version: 2, ghn_ward_id_v2: 1003509,
      ghn_district_id: null, ghn_ward_code: null, quan_huyen: null } });
    expect(await create(id), 201);
    assert.equal(sent().is_new_to_address, true);
    assert.ok(!Object.hasOwn(sent(), "to_district_name"));
    assert.equal(sent().to_address, "10 Synthetic Street, Fixture Ward, Fixture Province");
  });
  await test("03", "three-tier addresses", async () => {
    expect(await create(await order()), 201);
    assert.equal(sent().is_new_to_address, false);
    assert.equal(sent().is_new_from_address, false);
    assert.equal(sent().to_district_name, "Fixture District");
    assert.equal(sent().from_ward_name, "Fixture Ward");
  });
  for (const [id, name, options, code, http] of [
    ["04", "missing snapshots", { addressSnapshot: null }, "SHIPMENT_SNAPSHOT_REQUIRED", 422],
    ["05", "invalid address", { addressSnapshot: { ...receiver, ghn_ward_code: null } }, "SHIPMENT_ADDRESS_INVALID", 422],
    ["06", "invalid phone", { addressSnapshot: { ...receiver, so_dien_thoai: "invalid" } }, "SHIPMENT_PHONE_INVALID", 422],
    ["09", "online unpaid", { payment: { phuong_thuc: "BANKING", trang_thai: "PENDING" } }, "SHIPMENT_PAYMENT_INVALID", 422],
    ["10a", "missing payment", { payment: null }, "SHIPMENT_PAYMENT_INVALID", 422],
    ["10b", "payment amount mismatch", { payment: { phuong_thuc: "COD", trang_thai: "PENDING", so_tien: 10 } }, "SHIPMENT_PAYMENT_INVALID", 422],
    ["17", "ineligible order status", { status: "PENDING" }, "SHIPMENT_ORDER_INELIGIBLE", 409],
    ["46", "COD outside GHN limit", { total: "50000001.00" }, "SHIPMENT_PAYMENT_INVALID", 422],
    ["47", "parcel inconsistent with items", { quoteSnapshot: { ...quote, parcel: { ...quote.parcel, quantity: 3 } } }, "SHIPMENT_QUOTE_INVALID", 422],
    ["48", "unknown or wrong quote scope", { quoteSnapshot: { ...quote, environment: "PRODUCTION" } }, "SHIPMENT_QUOTE_SCOPE_MISMATCH", 409],
  ]) await test(id, name, async () => {
    const count = mock.creates.length;
    expect(await create(await order(options)), http, code);
    assert.equal(mock.creates.length, count);
  });
  await test("07", "COD exact and frozen payload", async () => {
    const row = expect(await create(await order()), 201);
    assert.equal(sent().cod_amount, 193000);
    assert.equal(sent().payment_type_id, 1);
    assert.equal(sent().weight, 800);
    assert.deepEqual(sent().items, [{ name: "Fixture Product", code: "FX-1", quantity: 2 }]);
    const [[saved]] = await admin.query("SELECT request_snapshot FROM van_don WHERE ma_van_don = ?", [row.ma_van_don]);
    assert.deepEqual(saved.request_snapshot, sent());
    assert.ok(!JSON.stringify(saved).includes(token));
  });
  await test("08", "online settled COD zero", async () => {
    expect(await create(await order({ payment: { phuong_thuc: "MOMO", trang_thai: "PAID", ma_giao_dich: "fixture-paid" } })), 201);
    assert.equal(sent().cod_amount, 0);
  });
  await test("11", "flag off blocks create/reconcile and history stays readable", () => withEnv("GHN_SHIPMENT_ENABLED", "false", async () => {
    expect(await create(firstId), 503, "SHIPMENT_DISABLED");
    expect(await reconcile(firstId, firstShipment.ma_van_don), 503, "SHIPMENT_DISABLED");
    expect(await list(firstId), 200);
    expect(await status(firstId, "CANCELLED"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
  }));
  await test("13", "missing config and production URL", async () => {
    await withEnv("GHN_TOKEN", undefined, async () => expect(await create(firstId), 503, "GHN_SHIPMENT_NOT_CONFIGURED"));
    await withEnv("GHN_API_URL", "https://online-gateway.ghn.vn/shiip/public-api", async () => expect(await create(firstId), 503, "GHN_SHIPMENT_NOT_CONFIGURED"));
  });
  for (const [id, role, http, code] of [["14", "CUSTOMER", 403, "AUTH_FORBIDDEN"], ["15", null, 401, "AUTH_REQUIRED"]]) {
    await test(id, "all endpoints require ADMIN token", async () => {
      for (const result of await Promise.all([create(firstId, { role }), list(firstId, { role }),
        reconcile(firstId, firstShipment.ma_van_don, { role })])) expect(result, http, code);
    });
  }
  await test("16", "missing order and invalid IDs", async () => {
    for (const method of [create, list]) expect(await method("9007199254740993"), 404, "SHIPMENT_ORDER_NOT_FOUND");
    expect(await create("18446744073709551616"), 400, "SHIPMENT_ID_INVALID");
    expect(await reconcile(firstId, "1x"), 400, "SHIPMENT_ID_INVALID");
  });
  const concurrent = async targets => {
    const id = await order();
    const count = mock.creates.length;
    const results = await Promise.all(targets.map(target => create(id, { target })));
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal(mock.creates.length, count + 1);
    assert.equal(expect(await list(id), 200).length, 1);
  };
  await test("18", "two concurrent requests", () => concurrent([local.port, local.port]));
  await test("19", "two independent backend processes", async () => {
    const worker = await startWorker(mockPort, env);
    try { await concurrent([local.port, worker.port]); } finally { await shutdownChild(worker.child); }
  });
  await test("20", "CREATED blocks repeated Create", async () => expect(await create(firstId), 409, "SHIPMENT_ACTIVE"));
  await test("22", "timeout before GHN write", async () => {
    unknownId = await order();
    mock.mode("timeout-before");
    unknownShipment = expect(await create(unknownId), 202, "GHN_SHIPMENT_TIMEOUT");
    assert.equal(unknownShipment.trang_thai_xu_ly, "UNKNOWN");
    assert.ok(!mock.stored.has(unknownShipment.client_order_code));
  });
  await test("21", "UNKNOWN blocks repeated Create", async () => expect(await create(unknownId), 409, "SHIPMENT_ACTIVE"));
  await test("23/24/34", "timeout after write, reconcile and preserve reference", async () => {
    const id = await order();
    mock.mode("timeout-after");
    const row = expect(await create(id), 202, "GHN_SHIPMENT_TIMEOUT");
    assert.equal(row.ghn_order_code, null);
    const [snapshot] = await admin.query("SELECT request_snapshot FROM van_don WHERE ma_van_don = ?", [row.ma_van_don]);
    mock.mode("normal");
    const found = expect(await reconcile(id, row.ma_van_don), 200);
    assert.equal(found.ghn_order_code, mock.stored.get(row.client_order_code).order_code);
    assert.equal(found.client_order_code, row.client_order_code);
    assert.equal(found.trang_thai_ghn, "ready_to_pick");
    assert.equal(found.phi_van_chuyen_thuc_te, "21000.00");
    assert.equal(mock.fees.at(-1), found.ghn_order_code);
    assert.equal(mock.reads.at(-1), row.client_order_code);
    const [after] = await admin.query("SELECT request_snapshot FROM van_don WHERE ma_van_don = ?", [row.ma_van_don]);
    assert.deepEqual(after, snapshot);
  });
  await test("25", "not found remains UNKNOWN", async () => {
    const found = expect(await reconcile(unknownId, unknownShipment.ma_van_don), 202, "GHN_SHIPMENT_NOT_FOUND");
    assert.equal(found.is_active, 1);
    assert.equal(found.ghn_order_code, null);
    expect(await create(unknownId), 409, "SHIPMENT_ACTIVE");
  });
  await test("26/35", "invalid response never invents a waybill", async () => {
    for (const mode of ["invalid", "bad-eta"]) {
      mock.mode(mode);
      const row = expect(await create(await order()), 202, "GHN_SHIPMENT_INVALID_RESPONSE");
      assert.equal(row.ghn_order_code, null);
    }
  });
  await test("27", "documented rejection after POST can hide a write and never releases attempt", async () => {
    const id = await order();
    mock.mode("rejected");
    const row = expect(await create(id), 202, "GHN_SHIPMENT_REJECTION_UNVERIFIED");
    assert.equal(row.trang_thai_xu_ly, "UNKNOWN");
    assert.equal(row.ghn_order_code, null);
    assert.equal(row.is_active, 1);
    assert.ok(mock.stored.has(row.client_order_code));
    expect(await create(id), 409, "SHIPMENT_ACTIVE");
    mock.mode("normal");
    const found = expect(await reconcile(id, row.ma_van_don), 200);
    assert.equal(found.client_order_code, row.client_order_code);
    assert.equal(found.ghn_order_code, mock.stored.get(row.client_order_code).order_code);
  });
  await test("28", "gateway failure and duplicate result remain active", async () => {
    for (const mode of ["unavailable", "duplicate"]) {
      mock.mode(mode);
      const id = await order();
      const row = expect(await create(id), 202, "GHN_SHIPMENT_UNCERTAIN");
      assert.equal(row.ghn_order_code, null);
      expect(await create(id), 409, "SHIPMENT_ACTIVE");
    }
  });
  for (const [id, phase, kind, resultingState] of [["29", 1, "rollback", undefined], ["30", 1, "lost-ack", "CREATING"],
    ["31", 2, "rollback", "CREATING"], ["32", 2, "lost-ack", "CREATED"]]) {
    await test(id, `transaction ${phase} ${kind}`, async () => {
      const orderId = await order();
      const count = mock.creates.length;
      await withFault(phase, kind, async () => expect(await create(orderId), 503,
        phase === 1 ? "SHIPMENT_RESERVATION_UNCONFIRMED" : "SHIPMENT_RESULT_UNCONFIRMED"));
      assert.equal(mock.creates.length, count + (phase === 2 ? 1 : 0));
      const row = await last(orderId);
      assert.equal(row?.trang_thai_xu_ly, resultingState);
      if (phase === 1 && row) {
        const result = expect(await reconcile(orderId, row.ma_van_don), 202, "GHN_SHIPMENT_NOT_FOUND");
        assert.equal(result.is_active, 1);
      }
      if (phase === 2) {
        expect(await create(orderId), 409, "SHIPMENT_ACTIVE");
        expect(await reconcile(orderId, row.ma_van_don), 200);
      }
    });
  }
  await test("33", "process exits after provider write, a new process reconciles CREATING", async () => {
    const id = await order();
    const count = mock.creates.length;
    mock.mode("timeout-after");
    const worker = await startWorker(mockPort, env);
    const pending = create(id, { target: worker.port }).catch(() => null);
    await waitFor(() => mock.creates.length === count + 1);
    await shutdownChild(worker.child);
    assert.equal(await pending, null);
    const row = await last(id);
    assert.equal(row.trang_thai_xu_ly, "CREATING");
    expect(await create(id), 409, "SHIPMENT_ACTIVE");
    expect(await reconcile(id, row.ma_van_don), 200);
  });
  await test("36/37/49", "privacy in logs, responses and malformed JSON", async () => {
    const outputs = [];
    const original = console.error;
    console.error = (...args) => outputs.push(args);
    try {
      mock.mode("rejected");
      const rejected = expect(await create(await order()), 202, "GHN_SHIPMENT_REJECTION_UNVERIFIED");
      const invalidJson = await create(firstId, { raw: `{${token}` });
      expect(invalidJson, 400, "SHIPMENT_REQUEST_FAILED");
      const history = expect(await list(firstId), 200);
      const refresh = expect(await reconcile(firstId, firstShipment.ma_van_don), 200);
      const output = JSON.stringify([rejected, invalidJson, history, refresh, outputs]);
      for (const value of [token, secret, ...Object.values(contact), "request_snapshot", "INSERT INTO"]) assert.ok(!output.includes(value));
      expect(await create(firstId, { body: { cod_amount: 1 } }), 400, "SHIPMENT_INPUT_NOT_ALLOWED");
    } finally { console.error = original; }
  });
  await test("38/39/40/41/42", "order snapshot, totals, stock, Voucher and Flash Sale unchanged", async () => {
    const [[after]] = await admin.query("SELECT * FROM don_hang WHERE ma_dh = ?", [firstId]);
    const [inventory] = await admin.query("SELECT so_luong_ton FROM bien_the_san_pham");
    const [usage] = await admin.query("SELECT da_su_dung FROM voucher ORDER BY ma_voucher");
    assert.deepEqual(after, stable.before);
    assert.deepEqual(inventory, stable.inventory);
    assert.deepEqual(usage, stable.usage);
  });
  await test("43a", "create wins order cancellation race and pending blocks shipping", async () => {
    const id = await order();
    const count = mock.creates.length;
    mock.mode("timeout-after");
    const pending = create(id);
    await waitFor(() => mock.creates.length === count + 1);
    expect(await status(id, "CANCELLED"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
    expect(await status(id, "SHIPPING"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
    expect(await pending, 202, "GHN_SHIPMENT_TIMEOUT");
  });
  await test("43b", "cancellation wins race and restores stock, Voucher, Flash Sale once", async () => {
    const id = await order();
    const count = mock.creates.length;
    await admin.beginTransaction();
    try {
      await admin.query("SELECT ma_dh FROM don_hang WHERE ma_dh = ? FOR UPDATE", [id]);
      const cancelled = status(id, "CANCELLED");
      await waitFor(async () => {
        const [row] = await admin.query("SELECT 1 FROM performance_schema.data_lock_waits LIMIT 1");
        return row.length;
      });
      const creating = create(id);
      await admin.commit();
      expect(await cancelled, 200);
      expect(await creating, 409, "SHIPMENT_ORDER_INELIGIBLE");
      expect(await status(id, "CANCELLED"), 200);
      assert.equal(mock.creates.length, count);
      const [[{ so_luong_ton }]] = await admin.query("SELECT so_luong_ton FROM bien_the_san_pham WHERE ma_bien_the = 1");
      const [usage] = await admin.query("SELECT da_su_dung FROM voucher ORDER BY ma_voucher");
      assert.equal(so_luong_ton, 102);
      assert.deepEqual(usage.map(x => x.da_su_dung), [38, 19]);
    } finally { await admin.rollback(); }
  });
  await test("44", "wrong order, shop, environment or GHN identity blocked", async () => {
    const id = await order();
    const count = mock.reads.length;
    expect(await reconcile(id, firstShipment.ma_van_don), 404, "SHIPMENT_NOT_FOUND");
    await withEnv("GHN_SHOP_ID", "889", async () => expect(await reconcile(firstId, firstShipment.ma_van_don), 409, "SHIPMENT_SCOPE_MISMATCH"));
    await admin.query("UPDATE van_don SET environment = 'PRODUCTION' WHERE ma_van_don = ?", [firstShipment.ma_van_don]);
    try { expect(await reconcile(firstId, firstShipment.ma_van_don), 409, "SHIPMENT_SCOPE_MISMATCH"); }
    finally { await admin.query("UPDATE van_don SET environment = 'STAGING' WHERE ma_van_don = ?", [firstShipment.ma_van_don]); }
    assert.equal(mock.reads.length, count);
    for (const mode of ["wrong-shop", "wrong-reference"]) {
      mock.mode(mode);
      const data = expect(await reconcile(firstId, firstShipment.ma_van_don), 202, "GHN_SHIPMENT_IDENTITY_MISMATCH");
      assert.equal(data.ghn_order_code, firstShipment.ghn_order_code);
    }
  });
  await test("50", "warehouse names must match catalog before GHN write", async () => {
    const id = await order();
    const count = mock.creates.length;
    const rejected = await withEnv("GHN_SHIPMENT_FROM_WARD_NAME", "Wrong Ward", async () => {
      const row = expect(await create(id), 503, "GHN_SHIPMENT_PICKUP_UNVERIFIED");
      assert.equal(row.trang_thai_xu_ly, "FAILED");
      assert.equal(row.is_active, 0);
      assert.equal(row.ghn_order_code, null);
      return row;
    });
    assert.equal(mock.creates.length, count);
    const next = expect(await create(id), 201);
    assert.equal(next.attempt_no, 2);
    assert.notEqual(next.client_order_code, rejected.client_order_code);
    assert.match(next.client_order_code, /^EVA-[a-f0-9]{32}$/);
    assert.equal(mock.creates.length, count + 1);
  });
  await test("51", "SHIPPING with waybill, COMPLETED requires delivered", async () => {
    const id = await order();
    const row = expect(await create(id), 201);
    expect(await status(id, "SHIPPING"), 200);
    expect(await status(id, "COMPLETED"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
    mock.stored.get(row.client_order_code).status = "delivered";
    expect(await reconcile(id, row.ma_van_don), 200);
    expect(await status(id, "COMPLETED"), 200);
  });
  await test("52", "partially applied schema fails before external write", async () => {
    const id = await order();
    const count = mock.creates.length;
    await admin.query("ALTER TABLE van_don RENAME COLUMN last_synced_at TO fixture_old_synced_at");
    try {
      expect(await create(id), 503, "SHIPMENT_SCHEMA_NOT_READY");
      assert.equal(mock.creates.length, count);
    } finally {
      await admin.query("ALTER TABLE van_don RENAME COLUMN fixture_old_synced_at TO last_synced_at");
    }
  });
  await test("53", "crash before POST never unlocks an aged attempt", async () => {
    const id = await order();
    const count = mock.creates.length;
    mock.mode("hold-pickup");
    const worker = await startWorker(mockPort, env);
    const pending = create(id, { target: worker.port }).catch(() => null);
    await waitFor(() => last(id));
    await shutdownChild(worker.child);
    assert.equal(await pending, null);
    const row = await last(id);
    assert.equal(row.trang_thai_xu_ly, "CREATING");
    await admin.query("UPDATE van_don SET updated_at = '2026-01-01' WHERE ma_van_don = ?", [row.ma_van_don]);
    expect(await reconcile(id, row.ma_van_don), 202, "GHN_SHIPMENT_NOT_FOUND");
    expect(await create(id), 409, "SHIPMENT_ACTIVE");
    assert.equal(mock.creates.length, count);
  });
  await test("54", "reconcile miss while create is in flight preserves successful result", async () => {
    const id = await order();
    const count = mock.creates.length;
    mock.mode("hold-create");
    const pending = create(id);
    await waitFor(() => mock.creates.length === count + 1);
    try {
      const row = await last(id);
      mock.mode("missing");
      expect(await reconcile(id, row.ma_van_don), 202, "GHN_SHIPMENT_NOT_FOUND");
      expect(await create(id), 409, "SHIPMENT_ACTIVE");
    } finally {
      mock.mode("normal");
      mock.release();
      expect(await pending, 201);
    }
  });
  await test("55", "fee temporary failure preserves reconciled shipment and lookup can fill fee later", async () => {
    const id = await order();
    mock.mode("invalid");
    const row = expect(await create(id), 202, "GHN_SHIPMENT_INVALID_RESPONSE");
    mock.mode("fee-unavailable");
    const result = expect(await reconcile(id, row.ma_van_don), 200);
    assert.equal(result.phi_van_chuyen_thuc_te, null);
    mock.mode("normal");
    const refresh = expect(await reconcile(id, row.ma_van_don), 200);
    assert.equal(refresh.phi_van_chuyen_thuc_te, "21000.00");
  });
  await test("45", "4A address and 4B checkout through 4C shipment endpoint", async () => {
    const settings = {
      GHN_SHIPPING_CHECKOUT_ENABLED: "true", GHN_ITEM_WEIGHT_GRAMS: "300", GHN_PACKAGING_WEIGHT_GRAMS: "200",
      GHN_PACKAGE_LENGTH_CM: "30", GHN_PACKAGE_WIDTH_CM: "25",
      GHN_PACKAGING_HEIGHT_CM: "5", GHN_ITEM_HEIGHT_CM: "5", GHN_QUOTE_TTL_SECONDS: "300",
    };
    Object.assign(process.env, settings);
    const customer = (method, path, body) => call(method, path, { prefix: "checkout", role: "CUSTOMER", body });
    const id = expect(await customer("POST", "/addresses", { ...receiver, mac_dinh: true }), 201).ma_dia_chi;
    const items = { ma_dia_chi: id, items: [{ ma_bien_the: 1, so_luong: 2 }], ma_voucher: 2 };
    const shipping = expect(await customer("POST", "/quote", items), 200);
    const result = expect(await customer("POST", "", { ...items, quote_id: shipping.shipping_quote.quote_id,
      expected_pricing: shipping.pricing }), 201);
    const [[snapshot]] = await admin.query("SELECT shipping_quote_snapshot FROM don_hang WHERE ma_dh = ?", [result.ma_dh]);
    assert.equal(snapshot.shipping_quote_snapshot.environment, "STAGING");
    expect(await customer("PUT", `/addresses/${id}`, { ...receiver, dia_chi_chi_tiet: "99 New Synthetic Street" }), 200);
    expect(await status(result.ma_dh, "CONFIRMED"), 200);
    expect(await create(result.ma_dh), 201);
    assert.equal(sent().cod_amount, result.tong_tien);
    assert.ok(sent().to_address.startsWith(contact.dia_chi_chi_tiet));
  });
  await test("56", "Create 200 requires confirmed code, same shop, reference and COD", async () => {
    for (const mode of ["wrong-create-code", "wrong-shop", "wrong-reference", "wrong-cod", "missing"]) {
      const id = await order();
      mock.mode(mode);
      const code = mode === "missing" ? "GHN_SHIPMENT_NOT_FOUND" : "GHN_SHIPMENT_IDENTITY_MISMATCH";
      const row = expect(await create(id), 202, code);
      assert.equal(row.ghn_order_code, null);
      assert.equal(row.is_active, 1);
      assert.equal(mock.reads.at(-1), row.client_order_code);
      expect(await create(id), 409, "SHIPMENT_ACTIVE");
      mock.mode("normal");
      const correct = expect(await reconcile(id, row.ma_van_don), 200);
      assert.equal(correct.ghn_order_code, mock.stored.get(row.client_order_code).order_code);
    }
  });
  await test("57", "delayed reconciliation of UNKNOWN cannot overwrite delivery confirmed by another request", async () => {
    const id = await order();
    mock.mode("invalid");
    const row = expect(await create(id), 202, "GHN_SHIPMENT_INVALID_RESPONSE");
    const count = mock.reads.length;
    mock.mode("hold-detail");
    const delayed = reconcile(id, row.ma_van_don);
    try {
      await waitFor(() => mock.reads.length > count);
      mock.mode("normal");
      mock.stored.get(row.client_order_code).status = "delivered";
      const current = expect(await reconcile(id, row.ma_van_don), 200);
      assert.equal(current.trang_thai_ghn, "delivered");
    } finally {
      mock.release();
      assert.equal(expect(await delayed, 200).trang_thai_ghn, "delivered");
    }
    assert.equal((await last(id)).trang_thai_ghn, "delivered");
  });
  await test("58", "recipient names must agree with legacy and two-tier catalog codes before POST", async () => {
    const count = mock.creates.length;
    for (const addressSnapshot of [{ ...receiver, phuong_xa: "Wrong Ward" },
      { ...receiver, ghn_address_version: 2, ghn_ward_id_v2: 1003510, ghn_district_id: null, ghn_ward_code: null, quan_huyen: null }]) {
      const row = expect(await create(await order({ addressSnapshot })), 503, "GHN_SHIPMENT_ADDRESS_UNVERIFIED");
      assert.equal(row.trang_thai_xu_ly, "FAILED");
      assert.equal(row.is_active, 0);
    }
    assert.equal(mock.creates.length, count);
  });
  await test("59", "malformed shipment URL is redacted and no-token malformed JSON is rejected by auth", async () => {
    const marker = "synthetic-path-secret";
    const malformedPath = await list(`${marker}%`);
    expect(malformedPath, 400, "SHIPMENT_REQUEST_FAILED");
    assert.ok(!JSON.stringify(malformedPath).includes(marker));
    assert.equal(malformedPath.cache, "no-store");
    expect(await create(firstId, { role: null, raw: "{broken" }), 401, "AUTH_REQUIRED");
    expect(await create(firstId, { bearer: "wrong-fixture-bearer", raw: "{broken" }), 401, "AUTH_INVALID");
    expect(await create(firstId, { role: "CUSTOMER", raw: "{broken" }), 403, "AUTH_FORBIDDEN");
  });
  await test("60", "legacy middleware response shapes preserved", async () => {
    for (const [options, code, message] of [
      [{ role: null }, 401, "Vui lòng đăng nhập."],
      [{ bearer: "wrong-fixture-bearer" }, 401, "Token không hợp lệ hoặc đã hết hạn."],
      [{ role: "CUSTOMER" }, 403, "Bạn không có quyền truy cập."],
    ]) {
      const response = await call("GET", String(firstId), options);
      expect(response, code);
      assert.deepEqual(response.data, { success: false, message });
    }
    const generic = await call("PATCH", `${firstId}/status`, { raw: "{broken" });
    expect(generic, 400);
    assert.deepEqual(Object.keys(generic.data).sort(), ["message", "success"]);
    const shippingError = await call("POST", "/quote", { prefix: "checkout", role: "CUSTOMER", body: {} });
    expect(shippingError, 400, "INVALID_ADDRESS");
    assert.deepEqual(Object.keys(shippingError.data).sort(), ["code", "message", "success"]);
  });
  await test("61", "preexisting unverified waybill cannot progress until successful reconcile", async () => {
    const id = await order();
    const row = expect(await create(id), 201);
    await admin.query("UPDATE van_don SET trang_thai_ghn = NULL WHERE ma_van_don = ?", [row.ma_van_don]);
    expect(await status(id, "SHIPPING"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
    mock.mode("wrong-shop");
    expect(await reconcile(id, row.ma_van_don), 202, "GHN_SHIPMENT_IDENTITY_MISMATCH");
    expect(await status(id, "SHIPPING"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
    mock.mode("normal");
    expect(await reconcile(id, row.ma_van_don), 200);
    expect(await status(id, "SHIPPING"), 200);
  });
  await test("62", "Tx2 waits on the actual parent-order lock before applying the provider result", async () => {
    const id = await order();
    const count = mock.creates.length;
    mock.mode("hold-create");
    const pending = create(id);
    await waitFor(() => mock.creates.length > count);
    await admin.beginTransaction();
    try {
      await admin.query("SELECT ma_dh FROM don_hang WHERE ma_dh = ? FOR UPDATE", [id]);
      mock.mode("normal");
      mock.release();
      await waitFor(async () => {
        const [[{ waiting }]] = await admin.query(`SELECT EXISTS(
          SELECT 1 FROM performance_schema.data_lock_waits w
          JOIN performance_schema.data_locks l ON l.ENGINE_LOCK_ID = w.REQUESTING_ENGINE_LOCK_ID
          WHERE l.OBJECT_SCHEMA = DATABASE() AND l.OBJECT_NAME = 'don_hang'
        ) AS waiting`);
        return Boolean(waiting);
      });
      assert.equal((await last(id)).trang_thai_xu_ly, "CREATING");
    } finally {
      await admin.rollback();
      assert.equal(expect(await pending, 201).trang_thai_xu_ly, "CREATED");
    }
  });
  await test("63", "old quote snapshots are readable but cannot start a shipment across unknown scope", async () => {
    const { environment, ...legacyQuote } = quote;
    const id = await order({ quoteSnapshot: legacyQuote });
    const count = mock.creates.length;
    const adminView = expect(await call("GET", String(id)), 200);
    const customerView = expect(await call("GET", `my/${id}`, { role: "CUSTOMER" }), 200);
    assert.deepEqual(adminView.shipping_quote_snapshot, legacyQuote);
    assert.deepEqual(customerView.shipping_quote_snapshot, legacyQuote);
    expect(await create(id), 409, "SHIPMENT_QUOTE_SCOPE_MISMATCH");
    assert.deepEqual(expect(await list(id), 200), []);
    assert.equal(mock.creates.length, count);
  });
  await test("64", "legacy FAILED provider rejection cannot create another shipment or reverse stock and promotions", async () => {
    const id = await order();
    const count = mock.creates.length;
    const row = await withEnv("GHN_SHIPMENT_FROM_WARD_NAME", "Wrong Ward", async () =>
      expect(await create(id), 503, "GHN_SHIPMENT_PICKUP_UNVERIFIED"));
    await admin.query("UPDATE van_don SET last_error_code = 'GHN_SHIPMENT_REJECTED' WHERE ma_van_don = ?", [row.ma_van_don]);
    const [inventory] = await admin.query("SELECT so_luong_ton FROM bien_the_san_pham");
    const [usage] = await admin.query("SELECT da_su_dung FROM voucher ORDER BY ma_voucher");
    expect(await create(id), 409, "SHIPMENT_LEGACY_RESULT_UNVERIFIED");
    expect(await status(id, "CANCELLED"), 409, "SHIPMENT_LEGACY_RESULT_UNVERIFIED");
    expect(await status(id, "SHIPPING"), 409, "SHIPMENT_LEGACY_RESULT_UNVERIFIED");
    const [[{ trang_thai }]] = await admin.query("SELECT trang_thai FROM don_hang WHERE ma_dh = ?", [id]);
    assert.equal(trang_thai, "PACKING");
    const [afterInventory] = await admin.query("SELECT so_luong_ton FROM bien_the_san_pham");
    const [afterUsage] = await admin.query("SELECT da_su_dung FROM voucher ORDER BY ma_voucher");
    assert.deepEqual(afterInventory, inventory);
    assert.deepEqual(afterUsage, usage);
    assert.equal(mock.creates.length, count);
  });
}

async function verifyCancellation({ mockPort, env }) {
  async function fixture() {
    const id = await order();
    const shipment = expect(await create(id), 201);
    return { id, sid: shipment.ma_van_don, provider: mock.stored.get(shipment.client_order_code) };
  }
  function assertCancelled(row) {
    assert.equal(row.trang_thai_xu_ly, "CANCELLED");
    assert.equal(row.trang_thai_ghn, "cancel");
    assert.equal(row.is_active, 0);
    assert.match(row.cancelled_at, /Z$/);
  }
  async function assertActive(id, expected) {
    const row = await last(id);
    assert.equal(row.trang_thai_xu_ly, expected);
    assert.equal(row.is_active, 1);
    assert.equal(row.cancelled_at, null);
  }
  await test("4C4-01", "private DB-only detail and scoped authorization", async () => {
    const { id, sid } = await fixture();
    const other = await order();
    const reads = mock.reads.length;
    const res = await withEnv("GHN_SHIPMENT_ENABLED", "false", () => detail(id, sid));
    assert.equal(expect(res, 200).ma_van_don, sid);
    assert.equal(res.cache, "no-store");
    const body = JSON.stringify(res.data);
    for (const value of ["request_snapshot", token, ...Object.values(contact)]) assert.ok(!body.includes(value));
    for (const method of [detail, cancel]) {
      expect(await method(other, sid), 404, "SHIPMENT_NOT_FOUND");
      expect(await method(id, sid, { role: "CUSTOMER" }), 403, "AUTH_FORBIDDEN");
      expect(await method(id, sid, { role: null }), 401, "AUTH_REQUIRED");
    }
    assert.equal(mock.reads.length, reads);
  });
  await test("4C4-02", "sync refreshes fee, status and ETA without changing EVA status", async () => {
    const { id, sid, provider } = await fixture();
    Object.assign(provider, { status: "delivered", leadtime: "2026-12-10T12:00:00Z", total_fee: 26500 });
    const row = expect(await reconcile(id, sid), 200);
    assert.equal(row.trang_thai_ghn, "delivered");
    assert.equal(row.phi_van_chuyen_thuc_te, "26500.00");
    assert.equal(row.estimated_delivery_at, "2026-12-10T12:00:00Z");
    const [[{ trang_thai }]] = await admin.query("SELECT trang_thai FROM don_hang WHERE ma_dh = ?", [id]);
    assert.equal(trang_thai, "PACKING");
  });
  await test("4C4-03", "cancel requires scope and verified pre-pickup status", async () => {
    const { id, sid, provider } = await fixture();
    const count = mock.cancels.length;
    expect(await cancel(id, sid, { body: { order_codes: [provider.order_code] } }), 400, "SHIPMENT_INPUT_NOT_ALLOWED");
    await withEnv("GHN_SHIPMENT_ENABLED", "false", async () => expect(await cancel(id, sid), 503, "SHIPMENT_DISABLED"));
    await withEnv("GHN_SHOP_ID", "889", async () => expect(await cancel(id, sid), 409, "SHIPMENT_SCOPE_MISMATCH"));
    await admin.query("UPDATE van_don SET environment = 'PRODUCTION' WHERE ma_van_don = ?", [sid]);
    expect(await cancel(id, sid), 409, "SHIPMENT_SCOPE_MISMATCH");
    await admin.query("UPDATE van_don SET environment = 'STAGING' WHERE ma_van_don = ?", [sid]);
    mock.mode("wrong-shop");
    const aborted = expectAttempt(await cancel(id, sid), 200, "NOT_SENT", "GHN_CANCEL_PREFLIGHT_UNVERIFIED");
    assert.equal(aborted.dispatch_authorized_at, null);
    await assertActive(id, "CREATED");
    mock.mode("normal");
    provider.status = "picked";
    expectAttempt(await cancel(id, sid), 200, "NOT_SENT", "GHN_CANCEL_INELIGIBLE");
    await assertActive(id, "CREATED");
    assert.equal(mock.cancels.length, count);
  });
  await test("4C4-04", "confirmed cancel preserves EVA financial state and permits new attempt", async () => {
    const { id, sid, provider } = await fixture();
    async function businessState() {
      return Promise.all([
        admin.query("SELECT * FROM don_hang WHERE ma_dh = ?", [id]),
        admin.query("SELECT * FROM thanh_toan WHERE ma_dh = ?", [id]),
        admin.query("SELECT * FROM chi_tiet_don_hang WHERE ma_dh = ?", [id]),
        admin.query("SELECT * FROM bien_the_san_pham"), admin.query("SELECT * FROM voucher"),
      ]).then(results => results.map(([rows]) => rows));
    }
    const before = await businessState();
    const count = mock.cancels.length;
    assertCancelled(expect(await cancel(id, sid), 200));
    assert.deepEqual(mock.cancels.slice(count), [provider.order_code]);
    assert.deepEqual(await businessState(), before);
    expect(await cancel(id, sid), 409, "SHIPMENT_CANCEL_INELIGIBLE");
    assert.equal(expect(await create(id), 201).attempt_no, 2);
  });
  await test("4C4-05", "per-order result false restores CREATED only after matching detail", async () => {
    const { id, sid } = await fixture();
    mock.mode("cancel-false");
    const res = await cancel(id, sid);
    const rejection = expectAttempt(res, 200, "REJECTED", "GHN_CANCEL_REJECTED");
    assert.equal(rejection.verified_ghn_status, "ready_to_pick");
    assert.ok(rejection.dispatch_authorized_at && rejection.finished_at);
    assert.ok(!JSON.stringify(res).includes(contact.nguoi_nhan));
    await assertActive(id, "CREATED");
  });
  await test("4C4-06", "mismatched, incomplete and delayed Cancel responses retain active", async () => {
    for (const [mode, code] of [["cancel-wrong", "GHN_CANCEL_INVALID_RESPONSE"],
      ["cancel-missing", "GHN_CANCEL_INVALID_RESPONSE"], ["cancel-delayed", "GHN_CANCEL_UNCONFIRMED"]]) {
      mock.mode("normal");
      const { id, sid, provider } = await fixture();
      mock.mode(mode);
      expectAttempt(await cancel(id, sid), 202, "UNKNOWN", code);
      await assertActive(id, "CANCEL_UNKNOWN");
      expect(await cancel(id, sid), 409, "SHIPMENT_CANCEL_INELIGIBLE");
      mock.mode("missing");
      expect(await reconcile(id, sid), 202, "GHN_SHIPMENT_NOT_FOUND");
      mock.mode("normal");
      for (const status of ["ready_to_pick", "delivered", "returned", "lost"]) {
        provider.status = status;
        expect(await reconcile(id, sid), 202, "GHN_CANCEL_UNCONFIRMED");
        await assertActive(id, "CANCEL_UNKNOWN");
      }
      provider.status = "cancel";
      assertCancelled(expect(await reconcile(id, sid), 200));
    }
  });
  await test("4C4-07", "timeouts on both sides of GHN write never resend POST", async () => {
    for (const mode of ["cancel-timeout-before", "cancel-timeout-after"]) {
      mock.mode("normal");
      const { id, sid, provider } = await fixture();
      const count = mock.cancels.length;
      mock.mode(mode);
      expectAttempt(await cancel(id, sid), 202, "UNKNOWN", "GHN_SHIPMENT_TIMEOUT");
      await assertActive(id, "CANCEL_UNKNOWN");
      mock.mode("normal");
      if (mode.endsWith("after")) assertCancelled(expect(await reconcile(id, sid), 200));
      else {
        assert.equal(provider.status, "ready_to_pick");
        expect(await reconcile(id, sid), 202, "GHN_CANCEL_UNCONFIRMED");
      }
      assert.equal(mock.cancels.length, count + 1);
    }
  });
  await test("4C4-08", "double cancel and EVA actions are blocked during in-flight cancellation", async () => {
    const { id, sid } = await fixture();
    const count = mock.cancels.length;
    mock.mode("cancel-timeout-after");
    const operation = cancel(id, sid);
    await waitFor(() => mock.cancels.length === count + 1);
    expect(await cancel(id, sid), 409, "SHIPMENT_CANCEL_INELIGIBLE");
    expect(await create(id), 409, "SHIPMENT_ACTIVE");
    expect(await status(id, "CANCELLED"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
    expect(await status(id, "SHIPPING"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
    const outcomes = await Promise.all([reconcile(id, sid), reconcile(id, sid)]);
    for (const result of outcomes) assertCancelled(expect(result, 200));
    assertCancelled(expect(await operation, 200));
    assert.equal(mock.cancels.length, count + 1);
  });
  await test("4C4-09", "rollback and lost commit ACK in reservation and result transactions", async () => {
    for (const [phase, kind, state] of [[1, "rollback", "CREATED"], [1, "lost-ack", "CANCELLING"],
      [3, "rollback", "CANCELLING"], [3, "lost-ack", "CANCELLED"]]) {
      const { id, sid } = await fixture();
      const count = mock.cancels.length;
      const requestId = randomUUID();
      await withFault(phase, kind, async () => expect(await cancel(id, sid, { requestId }), 503,
        phase === 1 ? "SHIPMENT_CANCEL_RESERVATION_UNCONFIRMED" : "SHIPMENT_CANCEL_RESULT_UNCONFIRMED"));
      assert.equal(mock.cancels.length, count + (phase === 3 ? 1 : 0));
      assert.equal((await last(id)).trang_thai_xu_ly, state);
      if (phase === 3 && kind === "rollback") assertCancelled(expect(await reconcile(id, sid), 200));
      if (phase === 1 && kind === "lost-ack") {
        expectAttempt(await reconcileAttempt(id, sid, requestId), 200, "NOT_SENT", "CANCEL_REQUEST_FENCED", requestId);
      }
    }
  });
  await test("4C4-10", "worker crash before and after Cancel POST remains recoverable", async () => {
    for (const mode of ["cancel-hold-preflight", "cancel-timeout-after"]) {
      mock.mode("normal");
      const { id, sid } = await fixture();
      const reads = mock.reads.length;
      const postCount = mock.cancels.length;
      const worker = await startWorker(mockPort, env);
      mock.mode(mode);
      const requestId = randomUUID();
      const operation = cancel(id, sid, { target: worker.port, requestId }).catch(() => null);
      await waitFor(() => mode === "cancel-hold-preflight" ? mock.reads.length > reads : mock.cancels.length > postCount);
      await shutdownChild(worker.child);
      assert.equal(await operation, null);
      await assertActive(id, "CANCELLING");
      mock.mode("normal");
      if (mode === "cancel-hold-preflight") {
        expectAttempt(await reconcileAttempt(id, sid, requestId), 200, "NOT_SENT", "CANCEL_REQUEST_FENCED", requestId);
        assert.equal((await last(id)).trang_thai_xu_ly, "CREATED");
      }
      else assertCancelled(expect(await reconcile(id, sid), 200));
      assert.equal(mock.cancels.length, postCount + (mode === "cancel-hold-preflight" ? 0 : 1));
    }
  });
  await test("4C4-11", "a stale sync cannot overwrite a confirmed cancellation", async () => {
    const { id, sid } = await fixture();
    const reads = mock.reads.length;
    mock.mode("hold-detail");
    const stale = reconcile(id, sid);
    await waitFor(() => mock.reads.length > reads);
    mock.mode("normal");
    try { assertCancelled(expect(await cancel(id, sid), 200)); }
    finally { mock.release(); }
    expect(await stale, 409, "SHIPMENT_RECONCILE_INELIGIBLE");
    assertCancelled(await last(id));
  });
}


async function verifyOrderLifecycle({ mockPort, env }) {
  const blocked = "SHIPMENT_RETURN_TO_PACKING_BLOCKED";
  const shipping = async (options) => {
    const id = await order(options);
    const shipment = expect(await create(id), 201);
    expect(await status(id, "SHIPPING"), 200);
    return { id, sid: shipment.ma_van_don, provider: mock.stored.get(shipment.client_order_code) };
  };
  const businessState = async (id) => {
    const reads = [
      ["SELECT * FROM don_hang WHERE ma_dh = ?", [id]],
      ["SELECT * FROM thanh_toan WHERE ma_dh = ?", [id]],
      ["SELECT * FROM chi_tiet_don_hang WHERE ma_dh = ?", [id]],
      ["SELECT * FROM bien_the_san_pham", []], ["SELECT * FROM voucher ORDER BY ma_voucher", []],
    ];
    const results = await Promise.all(reads.map(([query, params]) => admin.query(query, params)));
    const [[{ trang_thai, ngay_cap_nhat, ...orderFields }]] = results[0];
    return { trang_thai, business: [orderFields, ...results.slice(1).map(([rows]) => rows)] };
  };

  await test("4C47-01", "GHN shipments are required for SHIPPING", async () => {
    const id = await order();
    const reads = mock.reads.length;
    expect(await status(id, "SHIPPING"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
    assert.equal((await businessState(id)).trang_thai, "PACKING");
    assert.equal(mock.reads.length, reads);
  });
  await test("4C47-02", "confirmed cancellation allows PACKING with no COD or paid-order financial effects", async () => {
    for (const options of [{}, { payment: { phuong_thuc: "MOMO", trang_thai: "PAID", ma_giao_dich: "fixture-paid-lifecycle" } }]) {
      const { id, sid } = await shipping(options);
      const before = await businessState(id);
      expect(await cancel(id, sid), 200);
      assert.deepEqual(await businessState(id), before);
      expect(await status(id, "COMPLETED"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
      const changed = expect(await status(id, "PACKING"), 200);
      assert.equal(changed.trang_thai_truoc, "SHIPPING");
      assert.deepEqual(await businessState(id), { ...before, trang_thai: "PACKING" });
    }
  });
  await test("4C47-03", "replacement after PACKING has a new identity and preserves attempt history", async () => {
    const { id, sid } = await shipping();
    const cancelled = expect(await cancel(id, sid), 200);
    expect(await create(id), 409, "SHIPMENT_ORDER_INELIGIBLE");
    expect(await status(id, "PACKING"), 200);
    const replacement = expect(await create(id), 201);
    assert.equal(replacement.attempt_no, 2);
    assert.notEqual(replacement.ma_van_don, sid);
    assert.notEqual(replacement.client_order_code, cancelled.client_order_code);
    assert.deepEqual(expect(await list(id), 200), [replacement, cancelled]);
    expect(await status(id, "SHIPPING"), 200);
  });
  await test("4C47-04", "active or missing shipments block return to PACKING", async () => {
    const { id } = await shipping();
    expect(await status(id, "PACKING"), 409, blocked);
    const noShipment = await order({ status: "SHIPPING" });
    expect(await status(noShipment, "PACKING"), 409, blocked);
    assert.deepEqual(expect(await list(noShipment), 200), []);
    assert.equal((await businessState(id)).trang_thai, "SHIPPING");
    assert.equal((await businessState(noShipment)).trang_thai, "SHIPPING");
  });
  await test("4C47-05", "CANCELLING and CANCEL_UNKNOWN block PACKING across backend processes", async () => {
    const { id, sid } = await shipping();
    const worker = await startWorker(mockPort, env);
    const previous = mock.cancels.length;
    mock.mode("cancel-timeout-before");
    const pendingCancel = cancel(id, sid, { target: worker.port });
    try {
      await waitFor(() => mock.cancels.length === previous + 1);
      assert.equal((await last(id)).trang_thai_xu_ly, "CANCELLING");
      expect(await status(id, "PACKING"), 409, blocked);
      expect(await create(id), 409, "SHIPMENT_ACTIVE");
      expect(await cancel(id, sid), 409, "SHIPMENT_CANCEL_INELIGIBLE");
      expect(await reconcile(id, sid), 202, "GHN_CANCEL_UNCONFIRMED");
      assert.equal((await last(id)).trang_thai_xu_ly, "CANCEL_UNKNOWN");
      expect(await status(id, "PACKING"), 409, blocked);
      expectAttempt(await pendingCancel, 202, "UNKNOWN", "GHN_SHIPMENT_TIMEOUT");
      assert.equal(mock.cancels.length, previous + 1);
    } finally {
      await shutdownChild(worker.child);
    }
  });
  await test("4C47-06", "inconsistent CANCELLED and unknown FAILED history block PACKING", async () => {
    const { id, sid } = await shipping();
    expect(await cancel(id, sid), 200);
    await admin.execute("UPDATE van_don SET trang_thai_ghn = 'picked' WHERE ma_van_don = CAST(? AS UNSIGNED)", [sid]);
    expect(await status(id, "PACKING"), 409, blocked);
    await admin.execute("UPDATE van_don SET trang_thai_ghn = 'cancel', last_error_code = 'GHN_CANCEL_UNCONFIRMED' WHERE ma_van_don = CAST(? AS UNSIGNED)", [sid]);
    expect(await status(id, "PACKING"), 409, blocked);
    await admin.execute("UPDATE van_don SET last_error_code = NULL WHERE ma_van_don = CAST(? AS UNSIGNED)", [sid]);
    await admin.execute(`INSERT INTO van_don
      (ma_dh, attempt_no, client_order_code, ghn_shop_id, environment, trang_thai_xu_ly,
       is_active, request_snapshot, created_by, created_at, updated_at, last_error_code)
      VALUES (CAST(? AS UNSIGNED), 2, ?, 888, 'STAGING', 'FAILED', 0, JSON_OBJECT(), 1, UTC_TIMESTAMP(), UTC_TIMESTAMP(), 'GHN_SHIPMENT_REJECTED')`,
    [id, "EVA-" + randomUUID()]);
    expect(await status(id, "PACKING"), 409, "SHIPMENT_LEGACY_RESULT_UNVERIFIED");
    await admin.execute("UPDATE van_don SET last_error_code = NULL WHERE ma_dh = CAST(? AS UNSIGNED) AND attempt_no = 2", [id]);
    expect(await status(id, "PACKING"), 409, "SHIPMENT_LEGACY_RESULT_UNVERIFIED");
    await admin.execute("UPDATE van_don SET last_error_code = 'GHN_SHIPMENT_ADDRESS_UNVERIFIED' WHERE ma_dh = CAST(? AS UNSIGNED) AND attempt_no = 2", [id]);
    expect(await status(id, "PACKING"), 200);
  });
  await test("4C47-07", "reconcile commits a matching external cancellation from CREATED", async () => {
    const { id, sid, provider } = await shipping();
    const count = mock.cancels.length;
    provider.status = "cancel";
    mock.mode("wrong-reference");
    expect(await reconcile(id, sid), 202, "GHN_SHIPMENT_IDENTITY_MISMATCH");
    expect(await status(id, "PACKING"), 409, blocked);
    mock.mode("normal");
    const cancelled = expect(await reconcile(id, sid), 200);
    assert.equal(cancelled.trang_thai_xu_ly, "CANCELLED");
    assert.equal(cancelled.trang_thai_ghn, "cancel");
    assert.equal(cancelled.is_active, 0);
    assert.match(cancelled.cancelled_at, /Z$/);
    assert.equal(mock.cancels.length, count);
    expect(await status(id, "PACKING"), 200);
  });
  await test("4C47-08", "late Cancel preflight leaves the replacement and order untouched", async () => {
    const { id, sid, provider } = await shipping();
    const previous = mock.reads.length;
    const cancelCount = mock.cancels.length;
    mock.mode("hold-detail");
    const oldCancellation = cancel(id, sid);
    await waitFor(() => mock.reads.length > previous);
    mock.mode("normal");
    let replacement;
    try {
      expect(await status(id, "PACKING"), 409, blocked);
      provider.status = "cancel";
      assert.equal(expect(await reconcile(id, sid), 200).trang_thai_xu_ly, "CANCELLED");
      expect(await status(id, "PACKING"), 200);
      replacement = expect(await create(id), 201);
    } finally {
      mock.release();
    }
    assert.equal(expect(await oldCancellation, 200).ma_van_don, sid);
    assert.deepEqual(await last(id), replacement);
    assert.equal((await businessState(id)).trang_thai, "PACKING");
    assert.equal(mock.cancels.length, cancelCount);
  });
  await test("4C47-09", "non-GHN orders keep normal transitions and cannot return without cancellation", async () => {
    for (const quoteSnapshot of [null, { provider: "MANUAL" }]) {
      const id = await order({ quoteSnapshot });
      expect(await status(id, "SHIPPING"), 200);
      expect(await status(id, "PACKING"), 409, blocked);
      expect(await status(id, "COMPLETED"), 200);
    }
  });
  await test("4C47-10", "legacy schema allows manual delivery, missing shipment schema blocks a GHN order", async () => {
    const legacy = await order({ quoteSnapshot: null, addressSnapshot: null });
    const ghn = await order();
    await admin.query("RENAME TABLE van_don TO van_don_fixture_saved");
    try {
      expect(await status(ghn, "SHIPPING"), 503, "SHIPMENT_SCHEMA_NOT_READY");
      await admin.query("ALTER TABLE don_hang RENAME COLUMN shipping_quote_snapshot TO quote_fixture_saved");
      try {
        expect(await status(legacy, "SHIPPING"), 200);
        expect(await status(legacy, "PACKING"), 503, "SHIPMENT_SCHEMA_NOT_READY");
        expect(await status(legacy, "COMPLETED"), 200);
      } finally {
        await admin.query("ALTER TABLE don_hang RENAME COLUMN quote_fixture_saved TO shipping_quote_snapshot");
      }
    } finally {
      await admin.query("RENAME TABLE van_don_fixture_saved TO van_don");
    }
  });
  await test("4C47-11", "well-formed active GHN code is required for delivery", async () => {
    const id = await order();
    const { ma_van_don } = expect(await create(id), 201);
    await admin.execute("UPDATE van_don SET ghn_order_code = 'bad' WHERE ma_van_don = CAST(? AS UNSIGNED)", [ma_van_don]);
    expect(await status(id, "SHIPPING"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
  });
  await test("4C47-12", "adjacent order and shipment BIGINTs survive Admin reads, Cancel and PATCH", async () => {
    const previous = "9007199254740992";
    const exact = "9007199254740993";
    await order({ id: previous });
    await order({ id: exact });
    await admin.query("ALTER TABLE van_don AUTO_INCREMENT = 9007199254740992");
    const first = expect(await create(previous), 201);
    const second = expect(await create(exact), 201);
    assert.equal(first.ma_van_don, previous);
    assert.equal(second.ma_van_don, exact);
    assert.equal(second.ma_dh, exact);
    const rows = expect(await call("GET", ""), 200);
    assert.deepEqual(rows.filter(row => typeof row.ma_dh === "string").map(row => row.ma_dh).sort(), [previous, exact]);
    assert.equal(expect(await call("GET", exact), 200).ma_dh, exact);
    assert.equal(expect(await status(exact, "SHIPPING"), 200).ma_dh, exact);
    assert.equal(expect(await cancel(exact, second.ma_van_don), 200).ma_van_don, exact);
    assert.equal(expect(await status(exact, "PACKING"), 200).ma_dh, exact);
    assert.equal(expect(await detail(previous, first.ma_van_don), 200).trang_thai_xu_ly, "CREATED");
    assert.equal(expect(await call("GET", previous), 200).trang_thai, "PACKING");
  });
}

async function verifyCancelMigration(executable) {
  await test("4C476-M", "migration 009 preserves legacy rows, enforces constraints and restores a MySQL dump", async () => {
    const orderId = await order();
    const secondOrder = await order();
    const first = expect(await create(orderId), 201);
    const second = expect(await create(secondOrder), 201);
    const posts = mock.cancels.length;
    expect(await cancel(orderId, first.ma_van_don), 503, "SHIPMENT_CANCEL_SCHEMA_NOT_READY");
    assert.equal(mock.cancels.length, posts);
    await admin.execute("UPDATE van_don SET trang_thai_xu_ly = 'CANCELLING' WHERE ma_van_don = CAST(? AS UNSIGNED)", [first.ma_van_don]);
    await admin.execute("UPDATE van_don SET trang_thai_xu_ly = 'CANCEL_UNKNOWN' WHERE ma_van_don = CAST(? AS UNSIGNED)", [second.ma_van_don]);
    const selectLegacy = "SELECT * FROM van_don WHERE ma_van_don IN (CAST(? AS UNSIGNED), CAST(? AS UNSIGNED)) ORDER BY ma_van_don";
    const [legacy] = await admin.execute(selectLegacy, [first.ma_van_don, second.ma_van_don]);
    await admin.query(await readFile(new URL("../migrations/009_create_shipment_cancel_attempts.sql", import.meta.url), "utf8"));
    assert.deepEqual((await admin.execute(selectLegacy, [first.ma_van_don, second.ma_van_don]))[0], legacy);
    const table = "yeu_cau_huy_van_don";
    const [[{ count }]] = await admin.query(`SELECT COUNT(*) AS count FROM ${table}`);
    assert.equal(count, 0);
    const insert = (id, uuid, state, creator = "1") => admin.execute(
      `INSERT INTO ${table} (ma_van_don,cancel_request_id,status,created_by,created_at,updated_at)
       VALUES (CAST(? AS UNSIGNED),?,?,CAST(? AS UNSIGNED),UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))`,
      [id, uuid, state, creator],
    );
    const uuid = randomUUID();
    await insert(first.ma_van_don, uuid, "RESERVED");
    await assert.rejects(insert(second.ma_van_don, uuid, "RESERVED"), { code: "ER_DUP_ENTRY" });
    await assert.rejects(insert(first.ma_van_don, randomUUID(), "RESERVED"), { code: "ER_DUP_ENTRY" });
    await assert.rejects(insert("999999999999", randomUUID(), "RESERVED"), { code: "ER_NO_REFERENCED_ROW_2" });
    await assert.rejects(insert(second.ma_van_don, randomUUID(), "RESERVED", "99999"), { code: "ER_NO_REFERENCED_ROW_2" });
    await assert.rejects(insert(second.ma_van_don, randomUUID(), "DISPATCHING"), { code: "ER_CHECK_CONSTRAINT_VIOLATED" });
    await assert.rejects(insert(second.ma_van_don, randomUUID(), "NOT_SENT"), { code: "ER_CHECK_CONSTRAINT_VIOLATED" });
    await admin.query(`UPDATE ${table} SET status = 'NOT_SENT', result_code = 'CANCEL_REQUEST_FENCED', finished_at = UTC_TIMESTAMP(6)`);
    await insert(first.ma_van_don, randomUUID(), "RESERVED");

    const read = () => admin.query(`SELECT * FROM ${table} ORDER BY ma_yeu_cau`);
    const [snapshot] = await read();
    const [[definition]] = await admin.query(`SHOW CREATE TABLE ${table}`);
    assert.ok(verified && database.startsWith("eva_shipment_") && port !== 3306);
    const path = command => join(dirname(executable), command + extname(executable));
    const connectionArgs = ["--no-defaults", "--protocol=TCP", "--host", address, "--port", String(port), "--user", "root"];
    const { stdout: dump } = await promisify(execFile)(path("mysqldump"), [
      ...connectionArgs, "--no-tablespaces", "--single-transaction", "--set-gtid-purged=OFF", database, table,
    ], { windowsHide: true, timeout: 10000 });
    const restore = spawn(path("mysql"), [...connectionArgs, "--database", database], { windowsHide: true });
    restore.stdin.on("error", () => {});
    restore.stdin.end(dump);
    const [exitCode] = await once(restore, "close");
    assert.equal(exitCode, 0);
    assert.deepEqual((await read())[0], snapshot);
    const [[restored]] = await admin.query(`SHOW CREATE TABLE ${table}`);
    assert.deepEqual(restored, definition);
  });
}


async function verifyCancelAttempts({ mockPort, env }) {
  const fixture = async () => {
    const id = await order();
    const { ma_van_don: sid, client_order_code } = expect(await create(id), 201);
    return { id, sid, provider: mock.stored.get(client_order_code), requestId: randomUUID() };
  };
  await test("4C476-01", "strict UUID, route scope, authentication and no unexpected POST", async () => {
    const { id, sid, requestId } = await fixture();
    const other = await fixture();
    const count = mock.cancels.length;
    expect(await cancel(id, sid, { requestId: "incorrect" }), 400, "SHIPMENT_CANCEL_REQUEST_ID_INVALID");
    expect(await cancel(id, sid, { requestId: requestId + "\n" }), 400, "SHIPMENT_CANCEL_REQUEST_ID_INVALID");
    expect(await cancel(id, sid, { body: {} }), 400, "SHIPMENT_CANCEL_REQUEST_ID_INVALID");
    expect(await cancel(id, sid, { body: { cancel_request_id: requestId, additional: 1 } }), 400, "SHIPMENT_INPUT_NOT_ALLOWED");
    expect(await cancel(id, sid, { role: "CUSTOMER", requestId }), 403, "AUTH_FORBIDDEN");
    expect(await readAttempt(id, sid, requestId, { role: null }), 401, "AUTH_REQUIRED");
    expect(await reconcileAttempt(id, sid, requestId, { role: "CUSTOMER" }), 403, "AUTH_FORBIDDEN");
    expect(await reconcileAttempt(id, other.sid, requestId), 404, "SHIPMENT_NOT_FOUND");
    expect(await reconcileAttempt(id, sid, "not-a-uuid"), 400, "SHIPMENT_CANCEL_REQUEST_ID_INVALID");
    expect(await reconcileAttempt(id, sid, requestId, { body: { additional: 1 } }), 400, "SHIPMENT_INPUT_NOT_ALLOWED");
    assert.equal(mock.cancels.length, count);
  });
  await test("4C476-02", "same UUID is idempotent and different order or shipment cannot reuse it", async () => {
    const { id, sid, requestId } = await fixture();
    const other = await fixture();
    const count = mock.cancels.length;
    const initial = expectAttempt(await cancel(id, sid, { requestId }), 200, "CANCELLED", "GHN_CANCEL_CONFIRMED", requestId);
    assert.ok(initial.dispatch_authorized_at && initial.finished_at);
    assert.equal(initial.verified_ghn_status, "cancel");
    assert.deepEqual(expectAttempt(await cancel(id, sid, { requestId: requestId.toUpperCase() }), 200,
      "CANCELLED", "GHN_CANCEL_CONFIRMED", requestId), initial);
    for (const execute of [
      () => cancel(other.id, other.sid, { requestId }), () => readAttempt(other.id, other.sid, requestId),
      () => reconcileAttempt(other.id, other.sid, requestId),
    ]) expect(await execute(), 409, "SHIPMENT_CANCEL_REQUEST_CONFLICT");
    const replacement = expect(await create(id), 201);
    expect(await cancel(id, replacement.ma_van_don, { requestId }), 409, "SHIPMENT_CANCEL_REQUEST_CONFLICT");
    assert.equal(mock.cancels.length, count + 1);
  });
  await test("4C476-03", "GET of missing UUID is read-only; explicit fencing prevents late dispatch", async () => {
    const { id, sid, requestId } = await fixture();
    const count = mock.cancels.length, reads = mock.reads.length;
    expect(await readAttempt(id, sid, requestId), 404, "SHIPMENT_CANCEL_REQUEST_NOT_FOUND");
    expect(await readAttempt(id, sid, requestId), 404, "SHIPMENT_CANCEL_REQUEST_NOT_FOUND");
    const tombstone = expectAttempt(await reconcileAttempt(id, sid, requestId), 200, "NOT_SENT", "CANCEL_REQUEST_FENCED", requestId);
    assert.equal(tombstone.dispatch_authorized_at, null);
    assert.ok(tombstone.finished_at);
    const worker = await startWorker(mockPort, env);
    try {
      assert.deepEqual(expectAttempt(await cancel(id, sid, { requestId, target: worker.port }), 200,
        "NOT_SENT", "CANCEL_REQUEST_FENCED", requestId), tombstone);
    } finally { await shutdownChild(worker.child); }
    assert.equal(mock.reads.length, reads);
    assert.equal(mock.cancels.length, count);
    assert.equal((await last(id)).trang_thai_xu_ly, "CREATED");
  });
  await test("4C476-04", "two Admins and two processes serialize Cancel, duplicate UUID and competing UUID", async () => {
    const { id, sid, requestId } = await fixture();
    const worker = await startWorker(mockPort, env);
    await admin.query("INSERT IGNORE INTO tai_khoan (ma_tk,email,mat_khau,vai_tro) VALUES (3,'admin2@example.invalid','synthetic','ADMIN')");
    const { token: bearer } = await fixtureAdminLogin({ sql: admin, id: 3,
      request: fixtureMfaRequest(`http://${address}:${local.port}`, realFetch) });
    const count = mock.cancels.length;
    const reads = mock.reads.length;
    mock.mode("hold-detail");
    const first = cancel(id, sid, { requestId, target: worker.port });
    await waitFor(() => mock.reads.length > reads);
    mock.mode("normal");
    try {
      expectAttempt(await cancel(id, sid, { requestId, bearer }), 202, "RESERVED", null, requestId);
      expect(await cancel(id, sid, { bearer }), 409, "SHIPMENT_CANCEL_INELIGIBLE");
      assert.equal(mock.cancels.length, count);
      const [[actor]] = await admin.execute("SELECT CAST(created_by AS CHAR) AS id FROM yeu_cau_huy_van_don WHERE cancel_request_id = ?", [requestId]);
      assert.equal(actor.id, "1");
    } finally { mock.release(); }
    try {
      expectAttempt(await first, 200, "CANCELLED", "GHN_CANCEL_CONFIRMED", requestId);
      assert.equal(mock.cancels.length, count + 1);
    } finally { await shutdownChild(worker.child); }
  });
  await test("4C476-05", "fencing an in-flight reservation defeats its late preflight and leaves the next attempt intact", async () => {
    const { id, sid, requestId } = await fixture();
    const count = mock.cancels.length, reads = mock.reads.length;
    mock.mode("hold-detail");
    const first = cancel(id, sid, { requestId });
    await waitFor(() => mock.reads.length > reads);
    mock.mode("normal");
    const next = randomUUID();
    try {
      expectAttempt(await reconcileAttempt(id, sid, requestId), 200, "NOT_SENT", "CANCEL_REQUEST_FENCED", requestId);
      expectAttempt(await cancel(id, sid, { requestId: next }), 200, "CANCELLED", "GHN_CANCEL_CONFIRMED", next);
    } finally { mock.release(); }
    expectAttempt(await first, 200, "NOT_SENT", "CANCEL_REQUEST_FENCED", requestId);
    expectAttempt(await readAttempt(id, sid, next), 200, "CANCELLED", "GHN_CANCEL_CONFIRMED", next);
    assert.equal(mock.cancels.length, count + 1);
  });
  await test("4C476-06", "lost dispatch commit ACK never posts or infers NOT_SENT", async () => {
    for (const kind of ["rollback", "lost-ack"]) {
      const { id, sid, requestId } = await fixture();
      const count = mock.cancels.length;
      await withFault(2, kind, async () => expect(await cancel(id, sid, { requestId }), 503, "SHIPMENT_CANCEL_DISPATCH_UNCONFIRMED"));
      if (kind === "rollback") {
        expectAttempt(await reconcileAttempt(id, sid, requestId), 200, "NOT_SENT", "CANCEL_REQUEST_FENCED", requestId);
      } else {
        const committed = expectAttempt(await readAttempt(id, sid, requestId), 200, "DISPATCHING", null, requestId);
        assert.ok(committed.dispatch_authorized_at);
        expectAttempt(await reconcileAttempt(id, sid, requestId), 202, "UNKNOWN", "GHN_CANCEL_UNCONFIRMED", requestId);
        expectAttempt(await cancel(id, sid, { requestId }), 202, "UNKNOWN", "GHN_CANCEL_UNCONFIRMED", requestId);
      }
      assert.equal(mock.cancels.length, count);
    }
  });
  await test("4C476-07", "process crash after durable authorization and before POST remains UNKNOWN across restart", async () => {
    const { id, sid, requestId, provider } = await fixture();
    const count = mock.cancels.length;
    const worker = await startWorker(mockPort, env, "crash-after-dispatch-commit");
    const stoppedAtCommit = Promise.race([once(worker.child, "message"),
      delay(5000, null, { ref: false }).then(() => { throw new Error("DISPATCH_COMMIT_NOT_OBSERVED"); })]);
    const operation = cancel(id, sid, { target: worker.port, requestId }).catch(() => null);
    try {
      const [message] = await stoppedAtCommit;
      assert.equal(message, "dispatch-committed");
    }
    finally { await shutdownChild(worker.child); }
    assert.equal(await operation, null);
    assert.equal(mock.cancels.length, count);
    const restarted = await startWorker(mockPort, env);
    try {
      const target = restarted.port;
      expectAttempt(await reconcileAttempt(id, sid, requestId, { target }), 202, "UNKNOWN", "GHN_CANCEL_UNCONFIRMED", requestId);
      expect(await cancel(id, sid, { target }), 409, "SHIPMENT_CANCEL_INELIGIBLE");
      mock.mode("missing");
      expectAttempt(await reconcileAttempt(id, sid, requestId, { target }), 202, "UNKNOWN", "GHN_SHIPMENT_NOT_FOUND", requestId);
      mock.mode("normal");
      provider.status = "cancel";
      const recorded = expectAttempt(await reconcileAttempt(id, sid, requestId, { target }),
        200, "CANCELLED", "GHN_CANCEL_CONFIRMED", requestId);
      assert.ok(recorded.dispatch_authorized_at);
      assert.equal(mock.cancels.length, count);
    } finally { await shutdownChild(restarted.child); }
  });
  await test("4C476-08", "unverified GHN rejection stays UNKNOWN", async () => {
    const { id, sid, requestId } = await fixture();
    const count = mock.cancels.length;
    mock.mode("cancel-false-unverified");
    expectAttempt(await cancel(id, sid, { requestId }), 202, "UNKNOWN", "GHN_SHIPMENT_IDENTITY_MISMATCH", requestId);
    mock.mode("normal");
    expectAttempt(await reconcileAttempt(id, sid, requestId), 202, "UNKNOWN", "GHN_CANCEL_UNCONFIRMED", requestId);
    assert.equal(mock.cancels.length, count + 1);
    assert.equal((await last(id)).trang_thai_xu_ly, "CANCEL_UNKNOWN");
  });
  await test("4C476-09", "legacy pending shipment never receives a synthesized attempt", async () => {
    const { id, sid, provider } = await fixture();
    await admin.execute("UPDATE van_don SET trang_thai_xu_ly = 'CANCELLING' WHERE ma_van_don = CAST(? AS UNSIGNED)", [sid]);
    const count = mock.cancels.length;
    expect(await reconcile(id, sid), 202, "GHN_CANCEL_UNCONFIRMED");
    provider.status = "cancel";
    expect(await reconcile(id, sid), 200);
    const [[{ total }]] = await admin.execute(
      "SELECT COUNT(*) AS total FROM yeu_cau_huy_van_don WHERE ma_van_don = CAST(? AS UNSIGNED)", [sid],
    );
    assert.equal(total, 0);
    assert.equal(mock.cancels.length, count);
  });
}


async function verifyEmptyCancelReference() {
  const mismatch = "GHN_SHIPMENT_IDENTITY_MISMATCH";
  const fixture = async () => {
    const id = await order();
    const original = expect(await create(id), 201);
    assert.ok(original.last_synced_at);
    return { id, sid: original.ma_van_don, requestId: randomUUID(), original,
      provider: mock.stored.get(original.client_order_code) };
  };
  const pending = async () => {
    const shipment = await fixture();
    const { id, sid, requestId } = shipment;
    mock.mode("cancel-delayed");
    const attempt = expectAttempt(await cancel(id, sid, { requestId }), 202, "UNKNOWN", "GHN_CANCEL_UNCONFIRMED", requestId);
    assert.ok(attempt.dispatch_authorized_at);
    mock.mode("normal");
    return shipment;
  };
  const assertCancelled = (row, original) => {
    assert.equal(row.trang_thai_xu_ly, "CANCELLED");
    assert.equal(row.trang_thai_ghn, "cancel");
    assert.equal(row.is_active, 0);
    assert.equal(row.last_error_code, null);
    assert.match(row.cancelled_at, /Z$/);
    for (const field of ["ma_van_don", "ghn_order_code", "client_order_code", "ghn_shop_id", "payment_type_id", "cod_amount"]) {
      assert.equal(row[field], original[field]);
    }
  };

  await test("CANCEL-REF-01", "reconcile an authorized cancellation when GHN detail clears the client reference", async () => {
    const { id, sid, requestId, original } = await fixture();
    const posts = mock.cancels.length;
    mock.mode("cancel-empty-reference");
    expectAttempt(await cancel(id, sid, { requestId }), 202, "UNKNOWN", mismatch, requestId);
    const readCount = mock.reads.length;
    const result = await reconcileAttempt(id, sid, requestId);
    const attempt = expectAttempt(result, 200, "CANCELLED", "GHN_CANCEL_CONFIRMED", requestId);
    assert.equal(attempt.verified_ghn_status, "cancel");
    assert.ok(attempt.dispatch_authorized_at && attempt.finished_at);
    assertCancelled(result.data.data, original);
    assert.deepEqual(mock.reads.slice(readCount), [original.ghn_order_code]);
    assert.deepEqual(mock.cancels.slice(posts), [original.ghn_order_code]);
  });

  await test("CANCEL-REF-02", "reconciliation still accepts an exact client reference", async () => {
    const { id, sid, requestId, provider, original } = await pending();
    provider.status = "cancel";
    const result = await reconcileAttempt(id, sid, requestId);
    expectAttempt(result, 200, "CANCELLED", "GHN_CANCEL_CONFIRMED", requestId);
    assertCancelled(result.data.data, original);
  });

  for (const [number, label, invalidDetails] of [
    ["03", "a different, blank-with-spaces, null or missing client reference", [
      { client_order_code: "EVA-DIFFERENT" }, { client_order_code: " " },
      { client_order_code: null }, { client_order_code: undefined },
    ]],
    ["04", "a different shop ID", [{ shop_id: 889 }]],
    ["05", "a different GHN order code", [{ order_code: "FXOTHER" }]],
    ["06", "a different COD amount", [{ cod_amount: 193001 }]],
    ["07", "a different payment type", [{ payment_type_id: 2 }]],
    ["08", "a non-cancelled GHN status", [{ status: "ready_to_pick" }]],
  ]) {
    await test(`CANCEL-REF-${number}`, `cancellation reconciliation rejects ${label}`, async () => {
      const { id, sid, requestId, original } = await pending();
      const posts = mock.cancels.length;
      for (const invalid of invalidDetails) {
        mock.overrideDetail({ status: "cancel", client_order_code: "", ...invalid });
        const result = await reconcileAttempt(id, sid, requestId);
        expectAttempt(result, 202, "UNKNOWN", mismatch, requestId);
        const row = result.data.data;
        assert.equal(row.trang_thai_xu_ly, "CANCEL_UNKNOWN");
        assert.equal(row.ghn_order_code, original.ghn_order_code);
        assert.equal(row.is_active, 1);
        assert.equal(row.cancelled_at, null);
      }
      assert.equal(mock.cancels.length, posts);
    });
  }

  await test("CANCEL-REF-09", "an absent or fenced cancellation attempt cannot use the empty-reference exception", async () => {
    const { id, sid, requestId, original } = await fixture();
    await admin.execute("UPDATE van_don SET trang_thai_xu_ly = 'CANCEL_UNKNOWN' WHERE ma_van_don = CAST(? AS UNSIGNED)", [sid]);
    mock.overrideDetail({ status: "cancel", client_order_code: "" });
    const reads = mock.reads.length;
    const posts = mock.cancels.length;
    const fenced = await reconcileAttempt(id, sid, requestId);
    expectAttempt(fenced, 200, "NOT_SENT", "CANCEL_REQUEST_FENCED", requestId);
    assert.equal(fenced.data.data.trang_thai_xu_ly, "CANCEL_UNKNOWN");
    assert.equal(mock.reads.length, reads);
    const legacy = expect(await reconcile(id, sid), 202, mismatch);
    assert.equal(legacy.trang_thai_xu_ly, "CANCEL_UNKNOWN");
    assert.equal(legacy.is_active, 1);
    assert.deepEqual(mock.reads.slice(reads), [original.ghn_order_code]);
    assert.equal(mock.cancels.length, posts);
  });

  await test("CANCEL-REF-10", "both reconcile routes settle the same cancellation once", async () => {
    const { id, sid, requestId, original } = await pending();
    mock.overrideDetail({ status: "cancel", client_order_code: "" });
    const posts = mock.cancels.length;
    const [tracked, generic] = await Promise.all([reconcileAttempt(id, sid, requestId), reconcile(id, sid)]);
    const attempt = expectAttempt(tracked, 200, "CANCELLED", "GHN_CANCEL_CONFIRMED", requestId);
    const row = tracked.data.data;
    assertCancelled(row, original);
    assert.deepEqual(expect(generic, 200), row);
    const reads = mock.reads.length;
    const snapshots = await Promise.all([reconcileAttempt(id, sid, requestId), reconcile(id, sid)]);
    assert.deepEqual(expectAttempt(snapshots[0], 200, "CANCELLED", "GHN_CANCEL_CONFIRMED", requestId), attempt);
    assert.deepEqual(expect(snapshots[1], 200), row);
    assert.deepEqual(await last(id), row);
    const [[{ count }]] = await admin.execute(
      "SELECT COUNT(*) AS count FROM yeu_cau_huy_van_don WHERE ma_van_don = CAST(? AS UNSIGNED)", [sid],
    );
    assert.equal(count, 1);
    assert.equal(mock.reads.length, reads);
    assert.equal(mock.cancels.length, posts);
  });

  await test("CANCEL-REF-11", "creation, unknown creation reconciliation and ordinary sync keep strict identity", async () => {
    const { id, sid, original } = await fixture();
    const posts = mock.cancels.length;
    mock.overrideDetail({ status: "cancel", client_order_code: "" });
    const regular = expect(await reconcile(id, sid), 202, mismatch);
    assert.equal(regular.trang_thai_xu_ly, "CREATED");
    assert.equal(regular.trang_thai_ghn, original.trang_thai_ghn);
    assert.equal(regular.is_active, 1);

    const freshId = await order();
    const unresolved = expect(await create(freshId), 202, mismatch);
    assert.equal(unresolved.trang_thai_xu_ly, "UNKNOWN");
    assert.equal(unresolved.ghn_order_code, null);
    const creates = mock.creates.length;
    const reads = mock.reads.length;
    const checked = expect(await reconcile(freshId, unresolved.ma_van_don), 202, mismatch);
    assert.equal(checked.trang_thai_xu_ly, "UNKNOWN");
    assert.equal(checked.ghn_order_code, null);
    assert.deepEqual(mock.reads.slice(reads), [unresolved.client_order_code]);
    assert.equal(mock.creates.length, creates);
    assert.equal(mock.cancels.length, posts);
  });

  await test("CANCEL-REF-12", "a tracked cancellation needs evidence of previously verified GHN detail", async () => {
    const { id, sid, requestId } = await pending();
    await admin.execute("UPDATE van_don SET last_synced_at = NULL WHERE ma_van_don = CAST(? AS UNSIGNED)", [sid]);
    mock.overrideDetail({ status: "cancel", client_order_code: "" });
    const result = await reconcileAttempt(id, sid, requestId);
    expectAttempt(result, 202, "UNKNOWN", mismatch, requestId);
    assert.equal(result.data.data.is_active, 1);
    assert.equal(result.data.data.cancelled_at, null);
  });
}

async function verifyFreeShipping() {
  await test("FREE-SHIPPING", "threshold, promotions, quote validation, stored COD and actual GHN fee", async () => {
    const customer = (method, path, body) => call(method, path, { prefix: "", role: "CUSTOMER", body });
    const policy = expect(await customer("GET", "store-settings/shipping-policy"), 200);
    assert.equal(policy.threshold, 500000);
    await admin.query("INSERT INTO san_pham (ma_sp,ma_dm,ten_sp,slug,gia) VALUES (2,1,'Free shipping fixture','free-shipping-fixture',600000)");
    await admin.query("INSERT INTO bien_the_san_pham (ma_bien_the,ma_sp,ma_mau,ma_size,sku,so_luong_ton,gia_rieng) VALUES (2,2,1,1,'FX-2',100,500000)");
    const contact1 = expect(await customer("POST", "checkout/addresses", receiver), 201).ma_dia_chi;
    const contact2 = expect(await customer("POST", "checkout/addresses", { ...receiver, dia_chi_chi_tiet: "Fixture Alternate" }), 201).ma_dia_chi;
    const cart = { ma_dia_chi: contact1, items: [{ ma_bien_the: 2, so_luong: 1 }] };
    const preview = body => customer("POST", "checkout/quote", body);
    const submit = (cartBody, quoted, expected = quoted.pricing) => customer("POST", "checkout", {
      ...cartBody, quote_id: quoted.shipping_quote.quote_id, expected_pricing: expected,
    });
    let exact;
    for (const [amount, remaining, fee] of [[475000, 25000, 23000], [499999, 1, 23000], [499999.99, 0.01, 23000],
      [500000, 0, 0], [510000, 0, 0]]) {
      await admin.execute("UPDATE bien_the_san_pham SET gia_rieng=? WHERE ma_bien_the=2", [amount]);
      const priced = expect(await preview(cart), 200);
      assert.deepEqual(priced.pricing.free_shipping, { threshold: 500000, remaining });
      assert.equal(priced.pricing.phi_van_chuyen, fee);
      assert.equal(priced.pricing.tong_tien, amount + fee);
      const gh = priced.shipping_quote;
      assert.deepEqual([gh.fee, gh.customer_fee, gh.merchant_subsidy], [23000, fee, 23000 - fee]);
      if (amount === 499999) expect(await submit(cart, priced, { ...priced.pricing, phi_van_chuyen: 0, tong_tien: amount }), 409);
      if (amount === 500000) exact = priced;
    }
    await admin.execute("UPDATE bien_the_san_pham SET gia_rieng=505000 WHERE ma_bien_the=2");
    const discounted = expect(await preview({ ...cart, ma_voucher: 2 }), 200);
    assert.deepEqual([discounted.pricing.tien_giam, discounted.pricing.free_shipping.remaining,
      discounted.pricing.phi_van_chuyen], [10000, 5000, 23000]);
    await admin.execute("UPDATE bien_the_san_pham SET gia_rieng=NULL WHERE ma_bien_the=2");
    const flash = expect(await preview(cart), 200);
    assert.deepEqual([flash.pricing.tam_tinh, flash.pricing.chi_tiet[0].ma_flash_sale,
      flash.pricing.free_shipping.remaining, flash.pricing.phi_van_chuyen], [480000, 1, 20000, 23000]);
    await admin.execute("UPDATE bien_the_san_pham SET gia_rieng=500000 WHERE ma_bien_the=2");
    expect(await submit({ ...cart, ma_dia_chi: contact2 }, exact), 409, "SHIPPING_QUOTE_CHANGED");
    expect(await submit({ ...cart, items: [{ ma_bien_the: 2, so_luong: 2 }] }, exact), 409, "SHIPPING_QUOTE_CHANGED");
    expect(await submit(cart, exact, { ...exact.pricing, phi_van_chuyen: 1, tong_tien: 500001 }), 409);
    await withEnv("GHN_QUOTE_TTL_SECONDS", "1", async () => {
      const expiring = expect(await preview(cart), 200);
      const now = Date.now;
      Date.now = () => now() + 2000;
      try { expect(await submit(cart, expiring), 409, "SHIPPING_QUOTE_EXPIRED"); }
      finally { Date.now = now; }
    });
    mock.mode("production-quote-unavailable");
    expect(await preview(cart), 502, "GHN_SHIPPING_UNAVAILABLE");
    mock.mode("normal");
    const placed = expect(await submit(cart, exact), 201);
    const [[saved]] = await admin.query("SELECT phi_van_chuyen, tong_tien, shipping_quote_snapshot FROM don_hang WHERE ma_dh=?", [placed.ma_dh]);
    const gh = saved.shipping_quote_snapshot;
    assert.deepEqual([saved.phi_van_chuyen, saved.tong_tien, gh.fee, gh.customer_fee, gh.merchant_subsidy],
      ["0.00", "500000.00", 23000, 0, 23000]);
    expect(await status(placed.ma_dh, "CONFIRMED"), 200);
    const shipment = expect(await create(placed.ma_dh), 201);
    assert.equal(sent().cod_amount, 500000);
    assert.equal(sent().payment_type_id, 1);
    assert.equal(shipment.phi_van_chuyen_thuc_te, "21000.00");
    assert.equal(expect(await reconcile(placed.ma_dh, shipment.ma_van_don), 200).phi_van_chuyen_thuc_te, "21000.00");
  });
}

async function verifyProduction(readOnly) {
  const profile = {
    GHN_ENVIRONMENT: "PRODUCTION", GHN_PRODUCTION_ENABLED: "true", GHN_PRODUCTION_WRITE_ENABLED: readOnly ? "false" : "true",
    GHN_PRODUCTION_TOKEN: productionToken, GHN_PRODUCTION_SHOP_ID: String(productionShop),
    GHN_PRODUCTION_FROM_ADDRESS_VERSION: "1", GHN_PRODUCTION_FROM_PROVINCE_ID: "202",
    GHN_PRODUCTION_FROM_DISTRICT_ID: "1452", GHN_PRODUCTION_FROM_WARD_CODE: "21012", GHN_PRODUCTION_FROM_WARD_ID_V2: "",
    GHN_PRODUCTION_FROM_NAME: "Fixture Production Sender", GHN_PRODUCTION_FROM_PHONE: "0900000003",
    GHN_PRODUCTION_FROM_ADDRESS: "20 Synthetic Street", GHN_PRODUCTION_FROM_PROVINCE_NAME: "Fixture Province",
    GHN_PRODUCTION_FROM_DISTRICT_NAME: "Fixture District", GHN_PRODUCTION_FROM_WARD_NAME: "Fixture Ward",
    GHN_SHIPPING_CHECKOUT_ENABLED: "true", GHN_ITEM_WEIGHT_GRAMS: "300", GHN_PACKAGING_WEIGHT_GRAMS: "200",
    GHN_PACKAGE_LENGTH_CM: "30", GHN_PACKAGE_WIDTH_CM: "25", GHN_PACKAGING_HEIGHT_CM: "5",
    GHN_ITEM_HEIGHT_CM: "5", GHN_QUOTE_TTL_SECONDS: "300",
    SEPAY_MODE: "TEST", SEPAY_BANKING_ENABLED: "true", SEPAY_MERCHANT: "EVA_GHN_FIXTURE",
    SEPAY_BANK_CODE: "TESTBANK", SEPAY_BANK_NAME: "Fixture Bank", SEPAY_ACCOUNT_NUMBER: "0000000042",
    SEPAY_ACCOUNT_NAME: "Fixture Account", SEPAY_MEMO_PREFIX: "", SEPAY_WEBHOOK_GATEWAY: "",
    SEPAY_WEBHOOK_ENABLED: "true", SEPAY_WEBHOOK_SECRET: "fixture-ghn-sepay-hmac",
  };
  const previous = Object.fromEntries(Object.keys(profile).map(key => [key, process.env[key]]));
  Object.assign(process.env, profile);
  const asCustomer = { prefix: "", role: "CUSTOMER" };
  const catalog = () => call("GET", "checkout/address-catalog/provinces?version=2", asCustomer);
  const newAddress = { ...receiver, ghn_address_version: 2, ghn_ward_id_v2: 1003509, ghn_district_id: null,
    ghn_ward_code: null, quan_huyen: null };
  const addressId = async addressSnapshot => {
    const [row] = await admin.query("INSERT INTO dia_chi SET ?", { ...addressSnapshot, ma_kh: 1 });
    return row.insertId;
  };
  const cart = (id, method) => ({ ma_dia_chi: id, ...(method && { phuong_thuc: method }),
    items: [{ ma_bien_the: 1, so_luong: 2 }] });
  const quoteOrder = body => call("POST", "checkout/quote", { ...asCustomer, body });
  const checkout = (body, pricing, shippingQuote, key) => call("POST", "checkout", { ...asCustomer,
    body: { ...body, expected_pricing: pricing, quote_id: shippingQuote.quote_id }, key });
  const book = async (body, key) => {
    const { pricing, pricing_exact, shipping_quote } = expect(await quoteOrder(body), 200);
    return expect(await checkout(body, pricing_exact ?? pricing, shipping_quote, key), 201);
  };
  const getOrder = id => call("GET", String(id));
  const { readGhnShippingConfig } = await import("../src/services/ghn-shipping.service.js");
  const productionOrder = () => order({ quoteSnapshot: {
    ...quote, environment: "PRODUCTION", pickup: readGhnShippingConfig().pickup.snapshot,
  } });
  try {
    const legacyId = await addressId(receiver);
    const modernId = await addressId(newAddress);
    await test("PROD-01", "Production is disabled by default and credentials never fall back to Staging", async () => {
      const requests = mock.productionRequests.length;
      for (const [key, value] of [
        ["GHN_PRODUCTION_ENABLED", "false"], ["GHN_PRODUCTION_TOKEN", undefined],
        ["GHN_PRODUCTION_TOKEN", token], ["GHN_PRODUCTION_SHOP_ID", "oops"],
        ["GHN_ENVIRONMENT", "production"], ["GHN_API_URL", production + "/shiip/public-api"],
      ]) {
        await withEnv(key, value, async () => {
          expect(await catalog(), 503, "GHN_CATALOG_NOT_CONFIGURED");
          expect(await quoteOrder(cart(legacyId)), 503, "GHN_SHIPPING_NOT_CONFIGURED");
        });
      }
      assert.equal(mock.productionRequests.length, requests);
    });

    await test("PROD-02", "bad sender config, incorrectly scoped shop and stale recipient fail before quote or create", async () => {
      for (const [key, value] of [
        ["GHN_PRODUCTION_FROM_ADDRESS_VERSION", "3"], ["GHN_PRODUCTION_FROM_NAME", ""],
        ["GHN_PRODUCTION_FROM_PHONE", "123"], ["GHN_PRODUCTION_FROM_WARD_ID_V2", "1003509"],
      ]) {
        await withEnv(key, value, async () => expect(await quoteOrder(cart(legacyId)), 503, "GHN_SHIPPING_NOT_CONFIGURED"));
      }
      for (const mode of ["production-shop-missing", "production-shop-inactive", "production-shop-wrong-ward"]) {
        mock.mode(mode);
        const start = mock.productionRequests.length;
        expect(await quoteOrder(cart(legacyId)), 503, "GHN_SHIPPING_NOT_CONFIGURED");
        assert.ok(!mock.productionRequests.slice(start).some(row => row.path.endsWith("/fee")));
      }
      const id = await productionOrder();
      const posts = mock.creates.length;
      expect(await create(id), 503, readOnly ? "GHN_PRODUCTION_WRITE_DISABLED" : "GHN_SHIPMENT_PICKUP_UNVERIFIED");
      assert.equal(mock.creates.length, posts);
      mock.mode("normal");
      await admin.execute("UPDATE dia_chi SET phuong_xa='Inactive Fixture Ward' WHERE ma_dia_chi=?", [legacyId]);
      try { expect(await quoteOrder(cart(legacyId)), 422, "ADDRESS_UPDATE_REQUIRED"); }
      finally { await admin.execute("UPDATE dia_chi SET phuong_xa=? WHERE ma_dia_chi=?", [receiver.phuong_xa, legacyId]); }
    });

    await test("PROD-03", "read-only gates, v1 catalog and fee use the Production shop and bounded shop pagination", async () => {
      await withEnv("GHN_PRODUCTION_WRITE_ENABLED", "false", async () => {
        const start = mock.productionRequests.length;
        expect(await catalog(), 200);
        mock.mode("production-shop-paginated");
        const priced = expect(await quoteOrder(cart(legacyId)), 200).shipping_quote;
        assert.equal(priced.fee, 23000);
        assert.equal(priced.service_id, 53320);
        assert.ok(priced.estimated_delivery_at);
        const requests = mock.productionRequests.slice(start);
        assert.deepEqual(requests.filter(row => row.path === "/v2/shop/all").map(row => row.query.offset), ["0", "901"]);
        assert.equal(requests.find(row => row.path.endsWith("/available-services")).payload.shop_id, productionShop);
        assert.equal(requests.find(row => row.path.endsWith("/fee")).payload.from_ward_code, "21012");
        const id = await productionOrder();
        expect(await create(id), 503, "GHN_PRODUCTION_WRITE_DISABLED");
        expect(await cancel(id, 1), 503, "GHN_PRODUCTION_WRITE_DISABLED");
        assert.deepEqual(expect(await list(id), 200), []);
      });
    });

    await test("PROD-FREE", "fee waiver still requires a fresh quote in the selected environment", async () => {
      const eligible = cart(legacyId);
      eligible.items[0].so_luong = 10;
      const staging = await withEnv("GHN_ENVIRONMENT", "STAGING", async () => expect(await quoteOrder(eligible), 200));
      assert.equal(staging.pricing.phi_van_chuyen, 0);
      assert.equal(staging.shipping_quote.merchant_subsidy, 23000);
      expect(await checkout(eligible, staging.pricing, staging.shipping_quote), 409, "SHIPPING_QUOTE_CHANGED");
      const live = expect(await quoteOrder(eligible), 200);
      assert.deepEqual([live.pricing.phi_van_chuyen, live.shipping_quote.fee, live.shipping_quote.merchant_subsidy], [0, 23000, 23000]);
      await withEnv("GHN_ENVIRONMENT", "STAGING", async () => {
        expect(await checkout(eligible, live.pricing, live.shipping_quote), 409, "SHIPPING_QUOTE_CHANGED");
      });
    });
    if (readOnly) return;

    await test("PROD-04", "two-level sender and receiver quote and create without inventing legacy ETA", async () => {
      const v2 = { GHN_PRODUCTION_FROM_ADDRESS_VERSION: "2", GHN_PRODUCTION_FROM_DISTRICT_ID: "",
        GHN_PRODUCTION_FROM_WARD_CODE: "", GHN_PRODUCTION_FROM_DISTRICT_NAME: "", GHN_PRODUCTION_FROM_WARD_ID_V2: "1003509" };
      Object.assign(process.env, v2);
      try {
        mock.mode("production-shop-wrong-address");
        expect(await quoteOrder(cart(modernId)), 503, "GHN_SHIPPING_NOT_CONFIGURED");
        mock.mode("normal");
        const start = mock.productionRequests.length;
        const created = await book(cart(modernId));
        const purchased = expect(await getOrder(created.ma_dh), 200);
        const saved = purchased.shipping_quote_snapshot;
        assert.equal(saved.environment, "PRODUCTION");
        assert.equal(saved.pickup.address_version, 2);
        assert.equal(saved.pickup.ward_id_v2, 1003509);
        assert.equal(saved.estimated_delivery_at, null);
        assert.equal(purchased.estimated_delivery_at, null);
        for (const row of mock.productionRequests.slice(start).filter(row => row.payload)) {
          const fields = row.payload;
          assert.equal(fields.is_new_from_address, true);
          assert.equal(fields.is_new_to_address, true);
          assert.equal(fields.from_ward_id_v2, 1003509);
          assert.equal(fields.to_ward_id_v2, 1003509);
          assert.ok(!Object.keys(fields).some(key => /district|ward_code/.test(key)));
        }
        assert.ok(!mock.productionRequests.slice(start).some(row => row.path.endsWith("/leadtime")));
        expect(await status(created.ma_dh, "CONFIRMED"), 200);
        const row = expect(await create(created.ma_dh), 201);
        assert.ok(row.estimated_delivery_at);
        assert.equal(sent().is_new_from_address, true);
        assert.equal(sent().is_new_to_address, true);
        assert.equal(sent().from_address, "20 Synthetic Street, Fixture Ward, Fixture Province");
        assert.ok(!Object.hasOwn(sent(), "from_district_name"));
      } finally {
        for (const key of Object.keys(v2)) process.env[key] = profile[key];
      }
    });

    await test("PROD-05", "Staging quote, waybill and verified delivery status cannot be reused in Production", async () => {
      const stable = await withEnv("GHN_ENVIRONMENT", "STAGING", async () => {
        const id = await order();
        const row = expect(await create(id), 201);
        const priced = expect(await quoteOrder(cart(legacyId)), 200);
        return { id, row, priced };
      });
      const start = mock.productionRequests.length;
      expect(await create(await order()), 409, "SHIPMENT_QUOTE_SCOPE_MISMATCH");
      expect(await reconcile(stable.id, stable.row.ma_van_don), 409, "SHIPMENT_SCOPE_MISMATCH");
      expect(await cancel(stable.id, stable.row.ma_van_don), 409, "SHIPMENT_SCOPE_MISMATCH");
      expect(await status(stable.id, "SHIPPING"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
      expect(await checkout(cart(legacyId), stable.priced.pricing, stable.priced.shipping_quote), 409, "SHIPPING_QUOTE_CHANGED");
      assert.equal(mock.productionRequests.length, start);
    });

    await test("PROD-06", "concurrent Production create reserves one COD waybill and keeps order workflow scoped", async () => {
      const id = await productionOrder();
      const posts = mock.creates.length;
      const attempts = await Promise.all([create(id), create(id)]);
      assert.deepEqual(attempts.map(res => res.status).sort(), [201, 409]);
      const row = attempts.find(res => res.status === 201).data.data;
      assert.equal(row.environment, "PRODUCTION");
      assert.equal(row.ghn_shop_id, productionShop);
      assert.equal(row.cod_amount, "193000.00");
      assert.equal(sent().cod_amount, 193000);
      assert.equal(sent().payment_type_id, 1);
      assert.equal(mock.creates.length, posts + 1);
      assert.equal(expect(await list(id), 200).length, 1);
      expect(await status(id, "SHIPPING"), 200);
      expect(await status(id, "COMPLETED"), 409, "SHIPMENT_ORDER_STATUS_CONFLICT");
      mock.stored.get(row.client_order_code).status = "delivered";
      expect(await reconcile(id, row.ma_van_don), 200);
      expect(await status(id, "COMPLETED"), 200);
    });

    await test("PROD-07", "Production sync is read-only, cancel is gated and repeat cancel reuses its result", async () => {
      const id = await productionOrder();
      const row = expect(await create(id), 201);
      const posts = mock.cancels.length;
      const requestId = randomUUID();
      await withEnv("GHN_PRODUCTION_WRITE_ENABLED", "false", async () => {
        expect(await reconcile(id, row.ma_van_don), 200);
        expect(await cancel(id, row.ma_van_don, { requestId }), 503, "GHN_PRODUCTION_WRITE_DISABLED");
        expect(await readAttempt(id, row.ma_van_don, requestId), 404, "SHIPMENT_CANCEL_REQUEST_NOT_FOUND");
      });
      for (let delivery = 0; delivery < 2; delivery++) {
        expectAttempt(await cancel(id, row.ma_van_don, { requestId }), 200, "CANCELLED", "GHN_CANCEL_CONFIRMED", requestId);
      }
      assert.equal(mock.cancels.length, posts + 1);
    });

    await test("PROD-08", "Production timeout and gateway errors retain UNKNOWN and never resubmit create", async () => {
      for (const [mode, error] of [["timeout-after", "GHN_SHIPMENT_TIMEOUT"], ["unavailable", "GHN_SHIPMENT_UNCERTAIN"]]) {
        const id = await productionOrder();
        const posts = mock.creates.length;
        mock.mode(mode);
        const held = expect(await create(id), 202, error);
        assert.equal(held.trang_thai_xu_ly, "UNKNOWN");
        assert.equal(held.ghn_order_code, null);
        mock.mode("normal");
        expect(await create(id), 409, "SHIPMENT_ACTIVE");
        const reconcileResult = await reconcile(id, held.ma_van_don);
        if (mode === "timeout-after") assert.equal(expect(reconcileResult, 200).trang_thai_xu_ly, "CREATED");
        else assert.equal(expect(reconcileResult, 202, "GHN_SHIPMENT_NOT_FOUND").trang_thai_xu_ly, "UNKNOWN");
        assert.equal(mock.creates.length, posts + 1);
      }
      mock.mode("production-quote-unavailable");
      const start = mock.productionRequests.length;
      expect(await quoteOrder(cart(legacyId)), 502, "GHN_SHIPPING_UNAVAILABLE");
      assert.equal(mock.productionRequests.slice(start).filter(row => row.path.endsWith("/available-services")).length, 2);
    });

    await test("PROD-09", "Production cancel with a lost acknowledgement reconciles without a second provider POST", async () => {
      const id = await productionOrder();
      const row = expect(await create(id), 201);
      const requestId = randomUUID();
      const posts = mock.cancels.length;
      mock.mode("cancel-timeout-after");
      expectAttempt(await cancel(id, row.ma_van_don, { requestId }), 202, "UNKNOWN", "GHN_SHIPMENT_TIMEOUT", requestId);
      expectAttempt(await cancel(id, row.ma_van_don, { requestId }), 202, "UNKNOWN", "GHN_SHIPMENT_TIMEOUT", requestId);
      mock.mode("normal");
      expectAttempt(await reconcileAttempt(id, row.ma_van_don, requestId), 200, "CANCELLED", "GHN_CANCEL_CONFIRMED", requestId);
      assert.equal(mock.cancels.length, posts + 1);
    });

    await test("PROD-10", "only verified SePay LIVE settlement can create Production waybill with COD zero", async () => {
      assert.ok(verified && database.startsWith("eva_shipment_") && port !== 3306);
      const migration = await readFile(new URL("../migrations/010_create_sepay_payment_tables.sql", import.meta.url), "utf8");
      for (const ddl of migration.replace(/^--[^\r\n]*$/gm, "").split(";").map(sql => sql.trim()).filter(Boolean)) {
        await admin.query(ddl);
      }
      const settle = async mode => withEnv("SEPAY_MODE", mode, async () => {
        const created = await book(cart(legacyId, "BANKING"), randomUUID());
        const orderId = created.ma_dh;
        const [[{ ma_chuyen_khoan: paymentCode, amount, bank_time: bankTime }]] = await admin.execute(`SELECT ma_chuyen_khoan,
          CAST(tien_vnd AS CHAR) AS amount, DATE_FORMAT(UTC_TIMESTAMP() + INTERVAL 7 HOUR,'%Y-%m-%d %H:%i:%s') AS bank_time
          FROM yeu_cau_thanh_toan WHERE ma_yeu_cau=CAST(? AS UNSIGNED)`, [created.payment.request_id]);
        // Put the fixture's second-resolution bank timestamp inside the payment window.
        await admin.execute(`UPDATE yeu_cau_thanh_toan SET tao_luc=UTC_TIMESTAMP(6)-INTERVAL 1 MINUTE,
          het_han_luc=tao_luc+INTERVAL 15 MINUTE, thu_lai_sau=het_han_luc, cap_nhat_luc=tao_luc
          WHERE ma_yeu_cau=CAST(? AS UNSIGNED)`, [created.payment.request_id]);
        const raw = JSON.stringify({ id: 11001, gateway: profile.SEPAY_BANK_CODE, accountNumber: profile.SEPAY_ACCOUNT_NUMBER,
          transferType: "in", transferAmount: Number(amount), content: paymentCode, code: paymentCode,
          subAccount: null, transactionDate: bankTime });
        const timestamp = String(Math.floor(Date.now() / 1000));
        const signature = "sha256=" + createHmac("sha256", profile.SEPAY_WEBHOOK_SECRET).update(timestamp + "." + raw).digest("hex");
        const response = await realFetch(`http://${address}:${local.port}/api/payment/sepay/webhook`, { method: "POST", body: raw,
          headers: { "Content-Type": "application/json", "X-SePay-Timestamp": timestamp, "X-SePay-Signature": signature } });
        assert.equal(response.status, 200);
        assert.equal(expect(await getOrder(orderId), 200).trang_thai_thanh_toan, "PAID");
        expect(await status(orderId, "CONFIRMED"), 200);
        return orderId;
      });
      const posts = mock.creates.length;
      expect(await create(await settle("TEST")), 422, "SHIPMENT_PAYMENT_INVALID");
      assert.equal(mock.creates.length, posts);
      const row = expect(await create(await settle("LIVE")), 201);
      assert.equal(row.cod_amount, "0.00");
      assert.equal(sent().cod_amount, 0);
      assert.equal(sent().payment_type_id, 1);
    });
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function verifyFinalAudit() {
  await test("4C48-01", "any unverified FAILED history prevents new shipment, status changes and Cancel", async () => {
    const id = await order();
    const failure = await withEnv("GHN_SHIPMENT_FROM_WARD_NAME", "Wrong Ward", async () =>
      expect(await create(id), 503, "GHN_SHIPMENT_PICKUP_UNVERIFIED"));
    const update = code => admin.execute("UPDATE van_don SET last_error_code = ? WHERE ma_van_don = CAST(? AS UNSIGNED)",
      [code, failure.ma_van_don]);
    const money = async () => Promise.all([
      admin.query("SELECT tong_tien, trang_thai FROM don_hang WHERE ma_dh = ?", [id]),
      admin.query("SELECT * FROM thanh_toan WHERE ma_dh = ?", [id]),
      admin.query("SELECT so_luong_ton FROM bien_the_san_pham"),
      admin.query("SELECT da_su_dung FROM voucher ORDER BY ma_voucher"),
    ]).then(rows => rows.map(result => result[0]));
    const before = await money();
    const count = () => [mock.creates.length, mock.cancels.length, mock.reads.length];
    const previous = count();
    for (const code of [null, "GHN_UNVERIFIED_LEGACY_FAILURE", "ghn_shipment_address_unverified", "GHN_SHIPMENT_ADDRESS_UNVERIFIED "]) {
      await update(code);
      expect(await create(id), 409, "SHIPMENT_LEGACY_RESULT_UNVERIFIED");
      expect(await status(id, "SHIPPING"), 409, "SHIPMENT_LEGACY_RESULT_UNVERIFIED");
      expect(await status(id, "CANCELLED"), 409, "SHIPMENT_LEGACY_RESULT_UNVERIFIED");
    }
    assert.deepEqual(await money(), before);
    assert.deepEqual(count(), previous);
    await update("GHN_SHIPMENT_ADDRESS_UNVERIFIED");
    const waybill = expect(await create(id), 201);
    const beforeCancel = count();
    for (const code of [null, "ghn_shipment_pickup_unverified", "GHN_SHIPMENT_PICKUP_UNVERIFIED "]) {
      await update(code);
      expect(await cancel(id, waybill.ma_van_don), 409, "SHIPMENT_LEGACY_RESULT_UNVERIFIED");
    }
    assert.deepEqual(count(), beforeCancel);
    await update("GHN_SHIPMENT_ADDRESS_UNVERIFIED");
    expect(await cancel(id, waybill.ma_van_don), 200);
    assert.deepEqual(await money(), before);
  });
  await test("4C48-02", "shipment CORS rejection is 403 and carries no-store", async () => {
    const id = await order();
    const url = `http://${address}:${local.port}/api/orders/${id}/shipments`;
    const authHeader = "Bearer " + auth("ADMIN");
    const allowedOrigin = "http://localhost:5173";
    const accepted = await realFetch(url, { headers: { origin: allowedOrigin, authorization: authHeader } });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.headers.get("access-control-allow-origin"), allowedOrigin);
    assert.equal(accepted.headers.get("cache-control"), "no-store");
    const denied = await realFetch(url, { headers: { origin: "https://unlisted.example.invalid", authorization: authHeader } });
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.has("access-control-allow-origin"), false);
    assert.equal(denied.headers.get("cache-control"), "no-store");
    assert.equal((await denied.json()).code, "SHIPMENT_REQUEST_FAILED");
  });
}

async function cleanup() {
  await Promise.all([...children].map(shutdownChild));
  await close(local?.server);
  await local?.pool.end();
  await close(mock?.server);
  if (verified) await admin.query("SHUTDOWN").catch(() => {});
  await admin?.end().catch(() => {});
  if (engine && engine.exitCode === null && engine.signalCode === null) {
    const ended = once(engine, "exit");
    if (!verified) engine.kill();
    await ended;
  }
  if (work && await realpath(work) === work && work.startsWith(join(await realpath(tmpdir()), "eva-shipment-test-"))) {
    await rm(work, { recursive: true, maxRetries: 5, retryDelay: 200 });
  }
}

if (workerMode) {
  assert.ok(process.connected && process.argv[4]);
  const worker = await backend(Number(process.argv[3]), process.argv[4]);
  if (process.argv[5] === "crash-after-dispatch-commit") {
    const getConnection = worker.pool.getConnection.bind(worker.pool);
    let transaction = 0;
    worker.pool.getConnection = async () => {
      const connection = await getConnection();
      if (++transaction !== 2) return connection;
      const commit = connection.commit.bind(connection);
      connection.commit = async () => {
        await commit();
        process.send("dispatch-committed");
        await new Promise(() => {});
      };
      return connection;
    };
  }
  process.send(worker.port);
} else {
  const migrationOnly = process.argv.includes("--migration-only");
  const productionOnly = process.argv.includes("--production-only");
  const productionReadOnly = process.argv.includes("--production-read-only");
  try {
    const [executable, ddlPath] = process.argv.slice(2);
    assert.ok(executable && ddlPath, "Usage: node server/scripts/verify-shipments.mjs <mysqld> <migration-007 schema-only JSON>");
    const fixture = await setup(executable, ddlPath);
    if (!migrationOnly) {
      const sql = await readFile(new URL("../migrations/014_checkout_idempotency_inventory_version.sql", import.meta.url), "utf8");
      for (const statement of sql.split(";").map(text => text.trim()).filter(Boolean)) await admin.query(statement);
    }
    if (migrationOnly || productionOnly) {
      await admin.query(await readFile(new URL("../migrations/008_create_shipments.sql", import.meta.url), "utf8"));
    } else {
      await verify(fixture);
      await verifyFreeShipping();
    }
    if (productionOnly) {
      await admin.query(await readFile(new URL("../migrations/009_create_shipment_cancel_attempts.sql", import.meta.url), "utf8"));
    } else {
      await verifyCancelMigration(executable);
    }
    if (!migrationOnly && !productionOnly) {
      await verifyCancellation(fixture);
      await verifyFinalAudit();
      await verifyOrderLifecycle(fixture);
      await verifyCancelAttempts(fixture);
      await verifyEmptyCancelReference();
    }
    if (!migrationOnly) await verifyProduction(productionReadOnly);
  } catch (error) {
    console.error("Harness error", error.code || error.name, error.stack?.split("\n").slice(0, 5).join("\n"));
    process.exitCode = 1;
  } finally {
    await cleanup();
    console.log(`ISOLATED_MYSQL=${verified} PORT=${port} PASSED=${passed}/${cases}`);
    const productionCases = productionReadOnly ? 4 : 11;
    if (passed !== cases || cases !== (migrationOnly ? 1 : (productionOnly ? 0 : 105) + productionCases)) process.exitCode = 1;
  }
}

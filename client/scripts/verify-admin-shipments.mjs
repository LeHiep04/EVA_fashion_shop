import { fixtureIdentity, selectFixtureCustomer, mockFixtureAuth, loginFixtureAdmin, reloadFixtureAdmin } from "./browser-session-fixture.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const [distPath, playwrightPath, chromePath, outputPath] = process.argv.slice(2);
assert.ok(distPath && playwrightPath && chromePath && outputPath,
  "Usage: node client/scripts/verify-admin-shipments.mjs <dist with VITE_API_URL=/api> <playwright-core index.mjs> <chrome> <screenshots>");
const require = createRequire(new URL("../../server/package.json", import.meta.url));
const express = require("express");
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
const dist = resolve(distPath);
const output = resolve(outputPath);
await mkdir(output, { recursive: true });
const site = express();
site.use("/api", (_req, res) => res.sendStatus(503)); // Never forward an unexpected API request.
site.use(express.static(dist));
site.get("*", (_req, res) => res.sendFile(resolve(dist, "index.html")));
const http = site.listen(0, "127.0.0.1");
if (!http.listening) await once(http, "listening");
const origin = `http://127.0.0.1:${http.address().port}`;
const browser = await chromium.launch({ executablePath: chromePath, headless: true,
  args: ["--disable-background-networking", "--no-first-run"] });

const token = "fixture-browser-auth-only";
const address = { ma_dia_chi: 1, nguoi_nhan: "Người nhận trong snapshot", so_dien_thoai: "0900000042",
  dia_chi_chi_tiet: "25 Đường Mẫu", tinh_thanh: "Hồ Chí Minh", quan_huyen: null, phuong_xa: "Phường Mẫu",
  ghn_address_version: 2, ghn_province_id: 1000001, ghn_ward_id_v2: 1003509, latitude: null, longitude: null };
const quote = { quote_id: "fixture-quote", provider: "GHN", service_id: 53320, service_type_id: 2, fee: 23000,
  parcel: { quantity: 1, weight: 500, length: 30, width: 25, height: 10, insurance_value: 170000 },
  estimated_delivery_at: "2026-12-04T17:30:00Z", expires_at: "2026-12-04T12:05:00Z",
  quoted_at: "2026-12-04T12:00:00Z", environment: "STAGING", pickup: { shop_id: 888, district_id: 1452, ward_code: "21012" } };
const next = { PENDING: ["CONFIRMED", "CANCELLED"], CONFIRMED: ["PACKING", "CANCELLED"],
  PACKING: ["SHIPPING", "CANCELLED"], SHIPPING: ["COMPLETED", "PACKING"], COMPLETED: [], CANCELLED: [] };

function order(id, options = {}) {
  const status = options.trang_thai ?? "PACKING";
  return { ma_dh: id, ma_kh: 2, ho_ten: "Khách hàng mẫu EVA", so_dien_thoai: "0900000041", ngay_dat: "2026-12-04T09:00:00Z",
    tam_tinh: "170000.00", tien_giam: "10000.00", phi_van_chuyen: "23000.00", tong_tien: "183000.00", so_tien: "183000.00",
    trang_thai: status, trang_thai_tiep_theo: next[status], phuong_thuc: "COD", trang_thai_thanh_toan: "PENDING",
    ma_giao_dich: null, thoi_gian_thanh_toan: null, ghi_chu: null, dia_chi_chi_tiet: "Địa chỉ sổ mới",
    shipping_address_snapshot: address, shipping_quote_snapshot: quote, estimated_delivery_at: quote.estimated_delivery_at,
    so_loai_san_pham: 1, chi_tiet: [{ ma_bien_the: 1, ten_san_pham: "Áo sơ mi lụa", sku: "EVA-LUA-01",
      don_gia: 170000, so_luong: 1, thanh_tien: 170000, ten_mau: "Kem", ten_size: "M" }], ...options };
}

function row(id, options = {}) {
  const state = options.trang_thai_xu_ly ?? "CREATED";
  const known = ["CREATED", "CANCELLING", "CANCELLED", "CANCEL_UNKNOWN"].includes(state);
  return { ma_dh: String(id), ma_van_don: "9007199254740993", provider: "GHN", attempt_no: 1,
    client_order_code: "EVA-92bafe6454a841d99d075d1c9aa1ed87", ghn_order_code: known ? "FXGHN22" : null,
    ghn_shop_id: 888, environment: "STAGING", trang_thai_xu_ly: state,
    trang_thai_ghn: state === "CANCELLED" ? "cancel" : known ? "ready_to_pick" : null, is_active: ["FAILED", "CANCELLED"].includes(state) ? 0 : 1,
    cod_amount: "183000.00", payment_type_id: 1, phi_van_chuyen_thuc_te: state === "CREATED" ? "41700.00" : null,
    last_error_code: null, estimated_delivery_at: state === "CREATED" ? "2026-12-04T17:30:00Z" : null,
    created_at: "2026-12-04T09:50:00Z", updated_at: "2026-12-04T09:51:30Z", ghn_created_at: null,
    last_synced_at: "2026-12-04T09:51:30Z", cancelled_at: state === "CANCELLED" ? "2026-12-04T10:00:00Z" : null, ...options };
}

const ok = (data, status = 200) => ({ status, json: { success: true, data } });
const fail = (status, code) => ({ status, json: { success: false, code, message: "RAW-PRIVATE-RESPONSE-MARKER" } });
const pending = (data, code) => ({ status: 202, json: { success: true, data, code } });
const attemptDate = "2026-12-04T10:00:00.000001Z";
const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
function cancelResult(data, requestId, status, result_code, overrides = {}) {
  const finished = ["NOT_SENT", "REJECTED", "CANCELLED"].includes(status);
  return { status: finished ? 200 : 202, json: {
    success: true, data, cancel_attempt: {
      ma_van_don: data.ma_van_don, cancel_request_id: requestId, status, result_code,
      verified_ghn_status: status === "CANCELLED" ? "cancel" : status === "REJECTED" ? "ready_to_pick" : null,
      created_at: attemptDate, updated_at: attemptDate, finished_at: finished ? attemptDate : null,
      dispatch_authorized_at: ["NOT_SENT", "RESERVED"].includes(status) ? null : attemptDate, ...overrides,
    },
  } };
}
const stats = { tong_don: 2, cho_xac_nhan: 1, da_xac_nhan: 0, dang_dong_goi: 1, dang_giao: 0, hoan_thanh: 0, da_huy: 0 };
const deferred = () => { let release; const wait = new Promise(resolve => { release = resolve; }); return { wait, release }; };
const allCalls = [];
const attemptedGhn = [];
const apiMismatches = [];
let total = 0;
const verify = async (fn, message = "Expected state was not observed") => {
  for (let tries = 0; tries < 100; tries++) {
    if (await fn()) return;
    await delay(35);
  }
  assert.fail(message);
};
const visible = (locator) => locator.waitFor({ state: "visible", timeout: 5000 });
const text = (locator, value) => verify(async () => (await locator.textContent({ timeout: 3000 }))?.includes(value), `Missing text: ${value}`);
const button = (page, name) => page.getByRole("button", { name, exact: true });
const creation = (page) => button(page, "Tạo vận đơn GHN");
const panel = (page) => page.getByRole("region", { name: "Vận đơn GHN" });
const shipmentPosts = (calls, id) => calls.filter(call => call.method === "POST" && call.path === `/api/orders/${id}/shipments`);
const reconciles = (calls, id) => calls.filter(call => call.method === "POST" && call.path.startsWith(`/api/orders/${id}/shipments/`) && call.path.endsWith("/reconcile"));
const postedOnce = (calls, id) => { assert.equal(shipmentPosts(calls, id).length, 1); };

let context;
async function launch(orders, options = {}) {
  await context?.close();
  const calls = [];
  const records = new Map(orders.map(item => [String(item.ma_dh), item]));
  const history = new Map(Object.entries(options.history ?? {}));
  const attempts = new Map();
  context = await browser.newContext({ viewport: options.viewport ?? { width: 1280, height: 900 }, locale: "vi-VN", timezoneId: "Pacific/Honolulu" });
  const role = options.role ?? "ADMIN";
  const identity = fixtureIdentity(token, role, 1, "Quản trị viên Mỹ Linh");
  if (role === "CUSTOMER") await selectFixtureCustomer(context, origin, token);
  await context.addInitScript(({ timeout, storageFailure }) => {
    if (storageFailure === "write") {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (/^eva_shipment_(?:pending|cancel_pending):/.test(key)) throw new DOMException("Storage full", "QuotaExceededError");
        return setItem.call(this, key, value);
      };
    } else if (storageFailure === "read") {
      const key = Storage.prototype.key;
      Storage.prototype.key = function (index) {
        if (this === localStorage) throw new DOMException("Storage unavailable", "SecurityError");
        return key.call(this, index);
      };
    }
    if (timeout) {
      const targeted = new WeakSet();
      const proto = XMLHttpRequest.prototype;
      const open = proto.open;
      const timeoutProperty = Object.getOwnPropertyDescriptor(proto, "timeout");
      proto.open = function (method, url, ...args) {
        if (method === "POST" && String(url).includes("/shipments")) targeted.add(this);
        return open.call(this, method, url, ...args);
      };
      Object.defineProperty(proto, "timeout", { ...timeoutProperty, set(value) {
        return timeoutProperty.set.call(this, targeted.has(this) ? timeout : value);
      } });
    }
  }, { timeout: options.timeout ?? 0, storageFailure: options.storageFailure });

  await context.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) {
      if (/(^|\.)ghn\.(vn|dev)$/.test(url.hostname)) attemptedGhn.push(url.hostname);
      if (url.pathname.startsWith("/api/orders")) apiMismatches.push("non-fixture-order-origin");
      return route.abort().catch(() => {});
    }
    if (!url.pathname.startsWith("/api/")) return route.continue().catch(() => {});
    if (await mockFixtureAuth(route, [identity])) return;
    const { pathname: path } = url;
    const method = req.method();
    const captured = { path, method, body: req.postDataJSON(), authenticated: req.headers().authorization === `Bearer ${token}` };
    calls.push(captured);
    allCalls.push(captured);

    let response;
    const match = /^\/api\/orders\/([0-9]+)(?:\/(status|shipments)(?:\/([0-9]+)(?:\/(reconcile|cancel))?)?)?$/.exec(path);
    const attemptMatch = /^\/api\/orders\/([0-9]+)\/shipments\/([0-9]+)\/cancel-attempts\/([a-f0-9-]+)(?:\/(reconcile))?$/.exec(path);
    const saveAttempt = (id, sid, uuid, result) => {
      if (result?.json?.cancel_attempt?.cancel_request_id === uuid && result.json.data.ma_van_don === sid) {
        attempts.set(uuid, { id, sid, result });
      }
      return result;
    };
    if (path === "/api/orders") response = ok([...records.values()]);
    else if (path === "/api/orders/stats") response = ok(stats);
    else if (attemptMatch) {
      const [, id, sid, uuid, action] = attemptMatch;
      if (!captured.authenticated) response = fail(401, "AUTH_REQUIRED");
      else if (!records.has(id)) response = fail(404, "SHIPMENT_ORDER_NOT_FOUND");
      else if (!uuidPattern.test(uuid)) response = fail(400, "SHIPMENT_CANCEL_REQUEST_ID_INVALID");
      else {
        const found = attempts.get(uuid);
        if (found && (found.id !== id || found.sid !== sid)) response = fail(409, "SHIPMENT_CANCEL_REQUEST_CONFLICT");
        else if (!action && method === "GET") {
          const read = await options.getCancelAttempt?.(id, history, sid, uuid, found?.result);
          response = read ?? (found ? { ...found.result, status: 200 } : fail(404, "SHIPMENT_CANCEL_REQUEST_NOT_FOUND"));
        } else if (action && method === "POST") {
          if (JSON.stringify(captured.body) !== "{}") apiMismatches.push("unexpected-attempt-post-body");
          response = saveAttempt(id, sid, uuid, await options.reconcileCancel?.(id, history, sid, uuid, found?.result))
            ?? found?.result ?? fail(404, "SHIPMENT_CANCEL_REQUEST_NOT_FOUND");
        }
      }
    }
    else if (match) {
      const [, id, kind, shipmentId, action] = match;
      const detail = records.get(id);
      if (!detail) response = fail(404, "SHIPMENT_ORDER_NOT_FOUND");
      else if (!captured.authenticated) response = fail(401, "AUTH_REQUIRED");
      else if (!kind && method === "GET") response = ok(detail);
      else if (kind === "shipments" && method === "GET" && !shipmentId) {
        response = await options.get?.(id, history) ?? ok(history.get(id) ?? []);
      } else if (kind === "shipments" && method === "GET" && shipmentId && !action) {
        const found = (history.get(id) ?? []).find(item => item.ma_van_don === shipmentId);
        response = found ? ok(found) : fail(404, "SHIPMENT_NOT_FOUND");
      } else if (kind === "shipments" && method === "POST") {
        const uuid = captured.body?.cancel_request_id;
        if (action === "cancel"
          ? !uuidPattern.test(uuid) || Object.keys(captured.body).length !== 1
          : JSON.stringify(captured.body) !== "{}") apiMismatches.push("unexpected-post-body");
        const handle = action === "cancel" ? options.cancel : action === "reconcile" ? options.reconcile : !shipmentId ? options.create : undefined;
        if (!handle) apiMismatches.push("unexpected-shipment-post");
        response = await handle?.(id, history, shipmentId, uuid, attempts) ?? fail(503, "SHIPMENT_DISABLED");
        if (action === "cancel") saveAttempt(id, shipmentId, uuid, response);
      } else if (kind === "status" && method === "PATCH") {
        const value = captured.body.trang_thai;
        if (!detail.trang_thai_tiep_theo.includes(value) || captured.body.trang_thai_hien_tai !== detail.trang_thai) {
          apiMismatches.push("unexpected-patch");
          response = fail(409, "STATUS_CHANGED");
        } else {
          records.set(id, { ...detail, trang_thai: value, trang_thai_tiep_theo: next[value] });
          response = ok({ ma_dh: detail.ma_dh, trang_thai: value, trang_thai_truoc: detail.trang_thai, trang_thai_tiep_theo: next[value] });
        }
      }
    } else if (path === "/api/store-settings") response = ok(null);
    else response = ok([]);
    if (response?.abort) return route.abort("failed").catch(() => {});
    return route.fulfill(response ?? fail(404, "FIXTURE_MISMATCH")).catch(() => {});
  });

  const page = await context.newPage();
  if (role === "ADMIN") await loginFixtureAdmin(page, origin, "/admin/orders");
  else await page.goto(`${origin}/admin/orders`);
  return { page, calls, history };
}

async function openOrder(page, id) {
  await page.getByRole("row").filter({ has: page.getByText(`#DH${id}`, { exact: true }) }).getByRole("button", { name: "Chi tiết" }).click();
  await visible(panel(page));
}
const closeOrder = (page) => button(page, "Đóng chi tiết đơn hàng").click();
async function openConfirm(page) {
  await creation(page).click();
  await visible(page.getByRole("dialog", { name: "Xác nhận tạo vận đơn GHN" }));
}
const confirm = (page) => button(page, "Xác nhận tạo vận đơn").click();
const reconcile = (page) => page.getByRole("button", { name: /^(Đối soát vận đơn|Đồng bộ trạng thái GHN|Đối soát kết quả hủy) lần tạo 1$/ });

async function test(ids, label, fn) {
  try {
    await fn();
    total += ids.length;
    console.log(`PASS ${ids.join(",")} ${label}`);
  } catch (error) {
    console.error(`FAIL ${ids.join(",")} ${label}\n${error.stack?.split("\n").slice(0, 9).join("\n")}`);
    process.exitCode = 1;
  }
}

try {
  await test([1, 2, 3, 6], "order modal, pending GET, empty history, confirmed eligibility", async () => {
    const gate = deferred();
    const { page } = await launch([order(11, { trang_thai: "CONFIRMED" })], { get: async () => { await gate.wait; return ok([]); } });
    await openOrder(page, 11);
    await visible(page.getByRole("dialog", { name: "Chi tiết đơn hàng #DH11" }));
    await visible(panel(page).getByText("Đang tải lịch sử vận đơn…"));
    assert.ok(await creation(page).isDisabled());
    gate.release();
    await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
    assert.ok(await creation(page).isEnabled());
  });
  await test([4, 5], "failed or invalid history fails closed and can be read again", async () => {
    let get = () => fail(503, "SHIPMENT_SCHEMA_NOT_READY");
    const { page, calls } = await launch([order(11)], { get: () => get() });
    await openOrder(page, 11);
    await text(panel(page).getByRole("alert"), "Cơ sở dữ liệu vận đơn chưa sẵn sàng");
    assert.ok(await creation(page).isDisabled());
    get = () => ok([row(12)]);
    await button(page, "Tải lại lịch sử").click();
    await text(panel(page).getByRole("alert"), "Phản hồi từ máy chủ thiếu dữ liệu xác minh");
    assert.ok(await creation(page).isDisabled());
    get = () => ok([row(11, { trang_thai_xu_ly: "FAILED", ghn_order_code: "MALFORMED42" })]);
    await button(page, "Tải lại lịch sử").click();
    await text(panel(page).getByRole("alert"), "Phản hồi từ máy chủ thiếu dữ liệu xác minh");
    assert.ok(await creation(page).isDisabled());
    get = () => ok([]);
    await button(page, "Tải lại lịch sử").click();
    await verify(() => creation(page).isEnabled());
    assert.equal(shipmentPosts(calls, 11).length, 0);
  });
  await test([7, 8, 9, 10, 11, 13, 14, 15, 16, 17], "eligibility, COD and online payment, cancel confirmation", async () => {
    const { page, calls } = await launch([
      order(11), order(12, { trang_thai: "PENDING" }), order(13, { trang_thai: "CANCELLED" }),
      order(14, { trang_thai: "COMPLETED" }), order(15, { shipping_address_snapshot: null }),
      order(16, { phuong_thuc: "MOMO", trang_thai_thanh_toan: "PAID", ma_giao_dich: "FIXTURE-PAID" }),
      order(17, { phuong_thuc: "BANKING" }), order(18, { so_tien: "1.00" }),
    ]);
    for (const [id, eligibility, match] of [
      [11, true, "183.000 ₫"], [12, false, "Chỉ tạo vận đơn"], [13, false, "Chỉ tạo vận đơn"],
      [14, false, "Chỉ tạo vận đơn"], [15, false, "Đơn thiếu địa chỉ"], [16, true, "0 ₫"],
      [17, false, "Thanh toán của đơn chưa đủ điều kiện"], [18, false, "chưa khớp tổng đơn hàng"],
    ]) {
      await openOrder(page, id);
      await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
      assert.equal(await creation(page).isEnabled(), eligibility);
      if (eligibility) {
        await openConfirm(page);
        await text(page.getByRole("dialog", { name: "Xác nhận tạo vận đơn GHN" }).locator(".shipment-confirm-data"), match);
        await button(page, "Quay lại").click();
      } else await text(panel(page), match);
      await closeOrder(page);
    }
    assert.equal(calls.filter(call => call.method === "POST").length, 0);
  });
  await test([12, 23, 24, 25, 26], "authoritative 409/422/503 codes, certainty and no raw upstream messages", async () => {
    const { environment, ...oldQuote } = quote;
    const cases = [
      [11, 409, "SHIPMENT_QUOTE_SCOPE_MISMATCH", "Báo giá thiếu thông tin môi trường", false],
      [12, 422, "SHIPMENT_PHONE_INVALID", "Số điện thoại nhận hàng đã chốt", false],
      [13, 503, "SHIPMENT_DISABLED", "chưa được bật", true],
      [14, 503, "SHIPMENT_SCHEMA_NOT_READY", "Cơ sở dữ liệu vận đơn chưa sẵn sàng", true],
      [15, 503, "SHIPMENT_RESERVATION_UNCONFIRMED", "Chưa xác nhận được lần tạo", true],
      [16, 503, "SHIPMENT_RESULT_UNCONFIRMED", "Chưa xác nhận được kết quả đã lưu", true],
      [17, 400, "SHIPMENT_INPUT_NOT_ALLOWED", "không được phép", false],
      [18, 404, "SHIPMENT_ORDER_NOT_FOUND", "Không tìm thấy đơn hàng", false],
    ];
    const { page, calls } = await launch(cases.map(([id]) => order(id, { shipping_quote_snapshot: id === 11 ? oldQuote : quote })), {
      create(id) { const found = cases.find(([key]) => String(key) === id); return fail(found[1], found[2]); },
    });
    for (const [id, , , message, blocked] of cases) {
      await openOrder(page, id); await openConfirm(page); await confirm(page);
      await text(panel(page).locator(".shipment-feedback"), message);
      await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
      assert.equal(await creation(page).isDisabled(), blocked);
      assert.ok(!(await panel(page).innerText()).includes("RAW-PRIVATE-RESPONSE-MARKER"));
      postedOnce(calls, id);
      await closeOrder(page);
    }
  });
  await test([18, 19, 20, 40], "one POST on synchronous double click, exact body, reopen after 201", async () => {
    const gate = deferred();
    const { page, calls } = await launch([order(11)], { create: async (id, history) => {
      await gate.wait;
      const created = row(id);
      history.set(id, [created]);
      return ok(created, 201);
    } });
    await openOrder(page, 11); await openConfirm(page);
    await button(page, "Xác nhận tạo vận đơn").evaluate(element => { element.click(); element.click(); });
    await visible(button(page, "Đang tạo vận đơn…"));
    await verify(() => shipmentPosts(calls, 11).length > 0);
    postedOnce(calls, 11);
    assert.deepEqual(shipmentPosts(calls, 11)[0].body, {});
    gate.release();
    await visible(panel(page).getByText("Đã tạo vận đơn GHN.", { exact: true }));
    await visible(panel(page).getByText("FXGHN22"));
    await closeOrder(page); await openOrder(page, 11);
    await visible(panel(page).getByText("FXGHN22"));
    assert.ok(await creation(page).isDisabled());
    postedOnce(calls, 11);
  });
  await test([21, 31], "202 create leads to existing waybill reconciliation", async () => {
    const { page, calls } = await launch([order(11)], {
      create(id, history) {
        const current = row(id, { trang_thai_xu_ly: "UNKNOWN", last_error_code: "GHN_SHIPMENT_TIMEOUT" });
        history.set(id, [current]);
        return pending(current, "GHN_SHIPMENT_TIMEOUT");
      },
      reconcile(id, history, shipmentId) {
        const found = row(id, { ma_van_don: shipmentId, trang_thai_ghn: "delivered" });
        history.set(id, [found]);
        return ok(found);
      },
    });
    await openOrder(page, 11); await openConfirm(page); await confirm(page);
    await visible(reconcile(page));
    await text(panel(page).locator(".shipment-feedback"), "GHN phản hồi quá thời gian");
    assert.equal(await panel(page).locator(".shipment-feedback.success").count(), 0);
    assert.ok(await creation(page).isDisabled());
    await reconcile(page).click();
    await visible(panel(page).getByText("Đã giao hàng", { exact: true }));
    assert.equal(reconciles(calls, 11)[0].path, "/api/orders/11/shipments/9007199254740993/reconcile");
    assert.deepEqual(reconciles(calls, 11)[0].body, {});
    postedOnce(calls, 11);
  });
  await test([22], "409 reloads and shows the existing active attempt", async () => {
    const { page, calls } = await launch([order(11)], { create(id, history) {
      history.set(id, [row(id, { trang_thai_xu_ly: "CREATING" })]);
      return fail(409, "SHIPMENT_ACTIVE");
    } });
    await openOrder(page, 11); await openConfirm(page); await confirm(page);
    await visible(panel(page).getByText("Đang tạo vận đơn", { exact: true }));
    await visible(reconcile(page));
    assert.ok(await creation(page).isDisabled());
    assert.ok(calls.filter(call => call.method === "GET" && call.path.endsWith("/shipments")).length >= 2);
  });
  await test([27, 30, 41], "real XHR timeout, GET empty and page refresh keep barrier", async () => {
    const gate = deferred();
    const { page, calls, history } = await launch([order(11), order(12)], { timeout: 250, create: async () => { await gate.wait; return ok({}, 201); } });
    await openOrder(page, 11); await openConfirm(page); await confirm(page);
    await text(panel(page).locator(".shipment-feedback"), "quá thời gian chờ");
    await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
    assert.ok(await creation(page).isDisabled());
    assert.equal(await page.evaluate(() => localStorage.getItem("eva_shipment_pending:11")), "1");
    await button(page, "Tải lại lịch sử").click();
    await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
    assert.ok(await creation(page).isDisabled());
    await reloadFixtureAdmin(page, origin, "/admin/orders"); await openOrder(page, 11);
    await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
    assert.ok(await creation(page).isDisabled());
    await closeOrder(page); await openOrder(page, 12);
    await verify(() => creation(page).isEnabled());
    await closeOrder(page);
    history.set("11", [row(11, { trang_thai_xu_ly: "UNKNOWN" })]);
    await openOrder(page, 11); await visible(reconcile(page));
    assert.ok(await creation(page).isDisabled());
    gate.release();
    postedOnce(calls, 11);
  });
  await test([28, 29], "network and invalid success response do not retry or unlock", async () => {
    const { page, calls } = await launch([order(11), order(12), order(13)], { create(id) {
      if (id === "11") return { abort: true };
      if (id === "12") return ok(row(99, { ghn_order_code: "WRONGCODE99" }), 201);
      const code = "GHN_SHIPMENT_PICKUP_UNVERIFIED";
      return { status: 503, json: { success: false, code,
        data: row(99, { trang_thai_xu_ly: "FAILED", last_error_code: code }) } };
    } });
    for (const [id, message] of [[11, "Mất kết nối"], [12, "thiếu dữ liệu xác minh"], [13, "thiếu dữ liệu xác minh"]]) {
      await openOrder(page, id); await openConfirm(page); await confirm(page);
      await text(panel(page).locator(".shipment-feedback"), message);
      await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
      assert.ok(await creation(page).isDisabled());
      assert.ok(!(await panel(page).innerText()).includes("WRONGCODE99"));
      postedOnce(calls, id);
      await closeOrder(page);
    }
  });
  await test([32, 33, 34, 35], "reconcile 202, missing, scope mismatch, timeout and wrong response ID", async () => {
    const modes = ["GHN_SHIPMENT_UNCERTAIN", "GHN_SHIPMENT_NOT_FOUND", "SHIPMENT_SCOPE_MISMATCH", "timeout", "wrong-id"];
    const orders = modes.map((_, i) => order(11 + i));
    const gate = deferred();
    const { page, calls } = await launch(orders, { timeout: 250,
      history: Object.fromEntries(orders.map(item => [item.ma_dh, [row(item.ma_dh, { trang_thai_xu_ly: "UNKNOWN" })]])),
      async reconcile(id, history) {
        const mode = modes[Number(id) - 11];
        if (mode === "timeout") { await gate.wait; return ok(row(id)); }
        if (mode === "wrong-id") return ok(row(id, { ma_van_don: "12345" }));
        if (mode === "SHIPMENT_SCOPE_MISMATCH") return fail(409, mode);
        const updated = { ...history.get(id)[0], last_error_code: mode };
        history.set(id, [updated]); return pending(updated, mode);
      },
    });
    const messages = ["chưa rõ", "Hãy chờ và đối soát lại thủ công", "Shop hoặc môi trường", "quá thời gian chờ", "thiếu dữ liệu"];
    for (const [i, message] of messages.entries()) {
      const id = i + 11;
      await openOrder(page, id); await reconcile(page).click();
      await text(panel(page).locator(".shipment-feedback"), message);
      await visible(reconcile(page));
      assert.equal(await panel(page).locator(".shipment-feedback.success").count(), 0);
      assert.ok(await creation(page).isDisabled());
      assert.equal(reconciles(calls, id).length, 1);
      await closeOrder(page);
    }
    gate.release();
    assert.equal(calls.filter(call => call.method === "POST" && !call.path.endsWith("/reconcile")).length, 0);
  });
  await test([36], "a late history GET cannot replace another order", async () => {
    const gate = deferred();
    const { page } = await launch([order(11), order(12)], { get: async id => {
      if (id === "11") await gate.wait;
      return ok([row(id, { ghn_order_code: id === "11" ? "ORDERA11" : "ORDERB12" })]);
    } });
    await openOrder(page, 11);
    await visible(panel(page).getByText("Đang tải lịch sử vận đơn…"));
    await closeOrder(page); await openOrder(page, 12);
    await visible(panel(page).getByText("ORDERB12"));
    gate.release(); await delay(200);
    assert.ok(await panel(page).getByText("ORDERB12").isVisible());
    assert.equal(await panel(page).getByText("ORDERA11").count(), 0);
  });
  await test([37, 38, 39], "close confirmation and switch orders while write requests are in flight", async () => {
    for (const mode of ["create", "reconcile"]) {
      const gate = deferred();
      async function handle(id, history) {
        await gate.wait;
        const result = row(id, { ghn_order_code: "LATEORDERA" }); history.set(id, [result]);
        return ok(result, mode === "create" ? 201 : 200);
      }
      const { page, calls } = await launch([order(11), order(12)], { [mode]: handle, history: mode === "reconcile"
        ? { 11: [row(11, { trang_thai_xu_ly: "UNKNOWN" })] } : {} });
      await openOrder(page, 11);
      if (mode === "create") {
        await openConfirm(page); await confirm(page);
        await visible(button(page, "Đang tạo vận đơn…"));
        await button(page, "Đóng xác nhận vận đơn").click();
      } else await reconcile(page).click();
      await verify(() => (mode === "create" ? shipmentPosts(calls, 11) : reconciles(calls, 11)).length === 1);
      await closeOrder(page); await openOrder(page, 12);
      await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
      const readsB = calls.filter(call => call.path === "/api/orders/12" || call.path === "/api/orders/12/shipments").length;
      gate.release(); await delay(200);
      assert.ok(await page.getByRole("dialog", { name: "Chi tiết đơn hàng #DH12" }).isVisible());
      assert.equal(await panel(page).getByText("LATEORDERA").count(), 0);
      assert.equal(calls.filter(call => call.path === "/api/orders/12" || call.path === "/api/orders/12/shipments").length, readsB);
      await closeOrder(page); await openOrder(page, 11);
      await visible(panel(page).getByText("LATEORDERA"));
      assert.ok(await creation(page).isDisabled());
    }
  });
  await test([42, 43, 44, 45, 46, 47, 48, 49, 50, 51], "all lifecycle states, distinct GHN labels, legacy error and history order", async () => {
    const states = [["CREATING", "Đang tạo vận đơn"], ["CREATED", "Đã tạo vận đơn"], ["FAILED", "Tạo vận đơn thất bại"],
      ["UNKNOWN", "Chưa xác định kết quả"], ["CANCELLING", "Đang hủy vận đơn"], ["CANCELLED", "Đã hủy vận đơn"],
      ["CANCEL_UNKNOWN", "Chưa xác định kết quả hủy"]];
    const entries = states.map(([state], i) => [11 + i, [row(11 + i, {
      trang_thai_xu_ly: state, ghn_order_code: state === "CREATED" ? "FXGHN22" : state === "FAILED" ? null : "MASKED423",
      last_error_code: state === "FAILED" ? "GHN_SHIPMENT_REJECTED" : null,
      trang_thai_ghn: state === "CREATED" ? "upstream_unknown_status" : state === "CANCELLED" ? "cancel" : null,
    })]]);
    entries.push([18, [row(18, { attempt_no: 2 }), row(18, {
      attempt_no: 1, ma_van_don: "9007199254740995", trang_thai_xu_ly: "FAILED", last_error_code: "GHN_SHIPMENT_PICKUP_UNVERIFIED",
    })]]);
    const { page } = await launch(entries.map(([id]) => order(id)), { history: Object.fromEntries(entries) });
    for (const [i, [state, label]] of states.entries()) {
      await openOrder(page, i + 11); await visible(panel(page).getByText(label, { exact: true }));
      if (["CREATING", "UNKNOWN", "FAILED"].includes(state)) assert.equal(await panel(page).getByText("MASKED423").count(), 0);
      if (["CANCELLING", "CANCELLED", "CANCEL_UNKNOWN"].includes(state)) await visible(panel(page).getByText("MASKED423", { exact: true }));
      if (state === "CREATED") {
        await visible(panel(page).getByText("Trạng thái GHN chưa được hỗ trợ"));
        assert.equal(await panel(page).getByText("Đã giao hàng", { exact: true }).count(), 0);
      }
      if (state === "FAILED") {
        assert.ok(await creation(page).isDisabled());
        await text(panel(page), "Lần tạo cũ từng bị GHN từ chối");
      }
      if (["FAILED", "CANCELLED"].includes(state)) assert.equal(await reconcile(page).count(), 0);
      else await visible(reconcile(page));
      await closeOrder(page);
    }
    await openOrder(page, 18);
    await visible(panel(page).getByRole("heading", { name: "Lần tạo 1" }));
    assert.deepEqual(await panel(page).locator(".shipment-attempt h4").allTextContents(), ["Lần tạo 2", "Lần tạo 1"]);
  });
  await test([52, 53, 54, 55, 56, 57, 66], "exact BIGINT, VND, timezone, hidden payload and original order snapshot", async () => {
    const id = "9007199254740999";
    const original = row(id, { request_snapshot: { to_phone: "PRIVATE-PHONE-MARKER" }, ghn_token: "PRIVATE-TOKEN-MARKER" });
    const { page, calls } = await launch([order(id)], { history: { [id]: [original,
      row(id, { ma_van_don: "9007199254740995", attempt_no: 2, trang_thai_xu_ly: "FAILED",
        cod_amount: "0.00", phi_van_chuyen_thuc_te: null })] }, reconcile: () => ok(original) });
    await openOrder(page, id); await visible(panel(page).getByText("FXGHN22"));
    await visible(page.getByText("Người nhận trong snapshot", { exact: true }));
    assert.equal(await page.getByText("Địa chỉ sổ mới", { exact: true }).count(), 0);
    await text(panel(page), "183.000 ₫"); await text(panel(page), "41.700 ₫"); await text(panel(page), "23.000 ₫");
    await text(page.locator(".orders-grand-total"), "183.000 ₫");
    const eta = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" })
      .format(new Date("2026-12-04T17:30:00Z"));
    const old = panel(page).locator(".shipment-attempt").filter({ has: page.getByRole("heading", { name: "Lần tạo 2", exact: true }) });
    const created = panel(page).locator(".shipment-attempt").filter({ has: page.getByRole("heading", { name: "Lần tạo 1", exact: true }) });
    await text(created.getByText("Dự kiến giao (giờ Việt Nam)").locator(".."), eta);
    await text(old.getByText("COD thu hộ").locator(".."), "0 ₫");
    await text(old.getByText("Cước GHN thực tế").locator(".."), "Chưa có dữ liệu");
    for (const forbidden of ["PRIVATE-PHONE-MARKER", "PRIVATE-TOKEN-MARKER", "request_snapshot"]) {
      assert.ok(!(await panel(page).innerText()).includes(forbidden));
    }
    await reconcile(page).click();
    await text(panel(page).locator(".shipment-feedback"), "Đã cập nhật kết quả đối soát");
    assert.equal(reconciles(calls, id)[0].path, `/api/orders/${id}/shipments/9007199254740993/reconcile`);
  });
  await test([58, 59, 60, 65, 67], "block incompatible state transitions and retain normal status changes", async () => {
    const { page, calls, history } = await launch([order(11), order(12, { trang_thai: "SHIPPING" }),
      order(13, { trang_thai: "CONFIRMED" }), order(14, { trang_thai: "PENDING", shipping_quote_snapshot: null, shipping_address_snapshot: null })],
    { history: { 11: [row(11, { trang_thai_xu_ly: "UNKNOWN" })], 12: [row(12)], 13: [row(13, { trang_thai_xu_ly: "CREATING" })] } });
    const select = page.getByRole("combobox", { name: "Chọn trạng thái tiếp theo" });
    const update = async (state) => {
      await select.selectOption(state); await button(page, "Cập nhật").click();
      await visible(page.getByText(state === "CANCELLED" ? "Đã hủy đơn hàng và hoàn tồn kho cùng lượt khuyến mãi đã dùng."
        : "Cập nhật trạng thái đơn hàng thành công.", { exact: true }));
    };
    await openOrder(page, 11); await visible(reconcile(page));
    assert.ok(await select.locator('option[value="CANCELLED"]').isDisabled());
    assert.ok(await select.locator('option[value="SHIPPING"]').isDisabled());
    await text(page.locator(".orders-detail-section").last(), "Hãy đối soát vận đơn GHN");
    assert.equal(calls.filter(call => call.method === "PATCH").length, 0);
    history.set("11", [row(11)]); await button(page, "Tải lại lịch sử").click();
    await visible(panel(page).getByText("FXGHN22")); await update("SHIPPING"); await closeOrder(page);
    await openOrder(page, 12); await visible(reconcile(page));
    assert.ok(await select.locator('option[value="COMPLETED"]').isDisabled());
    await text(page.locator(".orders-detail-section").last(), "GHN chưa xác nhận đã giao hàng");
    history.set("12", [row(12, { trang_thai_ghn: "delivered" })]); await button(page, "Tải lại lịch sử").click();
    await visible(panel(page).getByText("Đã giao hàng", { exact: true })); await update("COMPLETED"); await closeOrder(page);
    await openOrder(page, 13); await visible(reconcile(page)); await update("PACKING"); await closeOrder(page);
    await openOrder(page, 14); await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
    await update("CANCELLED");
    assert.deepEqual(calls.filter(call => call.method === "PATCH").map(call => call.body.trang_thai), ["SHIPPING", "COMPLETED", "PACKING", "CANCELLED"]);
    const legacy = await launch([order(15, { trang_thai: "PENDING", shipping_quote_snapshot: null, shipping_address_snapshot: null })], {
      get: () => fail(503, "SHIPMENT_SCHEMA_NOT_READY"),
    });
    await openOrder(legacy.page, 15); await visible(panel(legacy.page).getByRole("alert"));
    await legacy.page.getByRole("combobox", { name: "Chọn trạng thái tiếp theo" }).selectOption("CANCELLED");
    await button(legacy.page, "Cập nhật").click();
    await visible(legacy.page.getByText("Đã hủy đơn hàng và hoàn tồn kho cùng lượt khuyến mãi đã dùng.", { exact: true }));
  });
  await test([61], "existing auth sends bearer, shows API 401/403, protects Admin route", async () => {
    const { page, calls } = await launch([order(11), order(12)], { create: id => id === "11" ? fail(401, "AUTH_INVALID") : fail(403, "AUTH_FORBIDDEN") });
    // A 403 keeps the authenticated Admin; a 401 revokes the in-memory session.
    await openOrder(page, 12); await openConfirm(page); await confirm(page);
    await text(panel(page).locator(".shipment-feedback"), "không có quyền quản lý vận đơn");
    assert.ok(shipmentPosts(calls, 12)[0].authenticated);
    await closeOrder(page);
    await openOrder(page, 11); await openConfirm(page); await confirm(page);
    await page.waitForURL("**/login");
    postedOnce(calls, 11);
    assert.ok(shipmentPosts(calls, 11)[0].authenticated);
    assert.equal(await panel(page).count(), 0);
    const customer = await launch([order(11)], { role: "CUSTOMER" });
    await verify(() => !new URL(customer.page.url()).pathname.startsWith("/admin"));
    assert.ok(!customer.calls.some(call => call.path.startsWith("/api/orders")));
  });
  for (const [number, label, width, height] of [[62, "desktop", 1366, 950], [63, "tablet", 768, 1024], [64, "mobile", 390, 844]]) {
    await test([number], `${label} layout and screenshot`, async () => {
      const { page } = await launch([order(11)], { viewport: { width, height }, history: { 11: [row(11)] } });
      await openOrder(page, 11); await visible(panel(page).getByText("FXGHN22"));
      await panel(page).evaluate(node => node.scrollIntoView({ block: "start" }));
      assert.ok(await panel(page).evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      assert.ok(await panel(page).locator(".shipment-fields").evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      assert.ok(await reconcile(page).isEnabled());
      await page.screenshot({ path: resolve(output, `admin-shipments-${label}.png`), animations: "disabled" });
    });
  }
  const cancelButton = (page, attempt = 1) => button(page, `Hủy vận đơn GHN lần tạo ${attempt}`);
  const cancelConfirm = page => button(page, "Xác nhận hủy vận đơn");
  const cancelPosts = (calls, id) => calls.filter(c => c.method === "POST" && c.path.startsWith(`/api/orders/${id}/shipments/`) && c.path.endsWith("/cancel"));
  const cancelKey = "eva_shipment_cancel_pending:11";
  const rawMarkers = page => page.evaluate(key => Object.keys(localStorage)
    .filter(item => item === key || item.startsWith(key + ":")).map(item => localStorage.getItem(item)), cancelKey);
  const markers = async page => (await rawMarkers(page)).map(value => value.startsWith("{") ? JSON.parse(value).shipmentId : value);
  const trackedMarkers = async page => (await rawMarkers(page)).filter(value => value.startsWith("{")).map(value => JSON.parse(value));
  const marker = async page => (await markers(page))[0] ?? null;
  const statusSelect = page => page.getByRole("combobox", { name: "Chọn trạng thái tiếp theo", exact: true });
  const option = (page, state) => statusSelect(page).locator(`option[value="${state}"]`);
  const changeStatus = async (page, state) => {
    await statusSelect(page).selectOption(state);
    await button(page, "Cập nhật").click();
    await visible(page.getByText("Cập nhật trạng thái đơn hàng thành công.", { exact: true }));
  };
  const openCancel = async (page, attempt = 1) => {
    await cancelButton(page, attempt).click();
    await visible(page.getByRole("dialog", { name: "Xác nhận hủy vận đơn GHN" }));
  };
  await test([69], "manual sync updates actual fee without changing EVA total", async () => {
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] }, reconcile(id, history) {
      const updated = row(id, { phi_van_chuyen_thuc_te: "51200.00", trang_thai_ghn: "picking" });
      history.set(id, [updated]); return ok(updated);
    } });
    await openOrder(page, 11); await reconcile(page).click();
    await text(panel(page), "51.200 ₫"); await text(page.locator(".orders-grand-total"), "183.000 ₫");
    assert.equal(reconciles(calls, 11).length, 1);
    assert.equal(calls.filter(c => c.method === "PATCH").length, 0);
  });
  await test([70], "cancel eligibility and dismiss without POST", async () => {
    const { page, calls } = await launch([order(11), order(12), order(13, { trang_thai: "COMPLETED" })], {
      history: { 11: [row(11)], 12: [row(12, { trang_thai_ghn: "delivered" })], 13: [row(13)] }
    });
    await openOrder(page, 11); await openCancel(page); await button(page, "Quay lại").click();
    assert.equal(cancelPosts(calls, 11).length, 0); await closeOrder(page);
    await openOrder(page, 12); await visible(panel(page).getByText("FXGHN22")); assert.equal(await cancelButton(page).count(), 0); await closeOrder(page);
    await openOrder(page, 13); await visible(cancelButton(page)); assert.ok(await cancelButton(page).isDisabled());
  });
  await test([71], "cancel success, double click, history and no EVA PATCH", async () => {
    const gate = deferred();
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] }, async cancel(id, history, _sid, uuid) {
      await gate.wait; const updated = row(id, { trang_thai_xu_ly: "CANCELLED" }); history.set(id, [updated]);
      return cancelResult(updated, uuid, "CANCELLED", "GHN_CANCEL_CONFIRMED");
    } });
    await openOrder(page, 11); await openCancel(page);
    await cancelConfirm(page).evaluate(el => { el.click(); el.click(); });
    try {
      await verify(() => cancelPosts(calls, 11).length === 1);
      assert.equal(await marker(page), "9007199254740993");
      assert.deepEqual(await trackedMarkers(page), [{ orderId: "11", shipmentId: "9007199254740993",
        requestId: cancelPosts(calls, 11)[0].body.cancel_request_id }]);
      assert.ok(await button(page, "Đang hủy vận đơn…").isDisabled());
    } finally { gate.release(); }
    await visible(panel(page).getByText("Thời điểm xác nhận hủy", { exact: true }));
    await verify(() => creation(page).isEnabled()); assert.equal(await marker(page), null);
    assert.equal(cancelPosts(calls, 11).length, 1); assert.equal(calls.filter(c => c.method === "PATCH").length, 0);
    await text(page.locator(".orders-grand-total"), "183.000 ₫");
  });
  await test([72], "202 cancel and refresh preserve marker until verified cancellation", async () => {
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] }, cancel(id, history, _sid, uuid) {
      const updated = row(id, { trang_thai_xu_ly: "CANCEL_UNKNOWN", last_error_code: "GHN_CANCEL_UNCONFIRMED" });
      history.set(id, [updated]); return cancelResult(updated, uuid, "UNKNOWN", "GHN_CANCEL_UNCONFIRMED");
    }, reconcileCancel(id, history, _sid, uuid) {
      const updated = row(id, { trang_thai_xu_ly: "CANCELLED" });
      history.set(id, [updated]); return cancelResult(updated, uuid, "CANCELLED", "GHN_CANCEL_CONFIRMED");
    } });
    await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
    await visible(panel(page).getByText("Chưa xác định kết quả hủy", { exact: true }));
    assert.ok(await creation(page).isDisabled()); assert.equal(await marker(page), "9007199254740993");
    await reloadFixtureAdmin(page, origin, "/admin/orders"); await openOrder(page, 11); await visible(reconcile(page));
    assert.ok(await page.getByRole("combobox", { name: "Chọn trạng thái tiếp theo" }).isDisabled());
    await reconcile(page).click(); await verify(() => creation(page).isEnabled());
    assert.equal(await marker(page), null); assert.equal(cancelPosts(calls, 11).length, 1);
  });
  await test([73], "cancel timeout while server history stays CREATED must not unlock", async () => {
    const gate = deferred();
    const { page, calls } = await launch([order(11)], { timeout: 250, history: { 11: [row(11)] },
      async cancel(id, _history, _sid, uuid) {
        await gate.wait; return cancelResult(row(id, { trang_thai_xu_ly: "CANCELLED" }), uuid, "CANCELLED", "GHN_CANCEL_CONFIRMED");
      }, reconcileCancel: (id, _history, _sid, uuid) => cancelResult(row(id), uuid, "UNKNOWN", "GHN_CANCEL_UNCONFIRMED") });
    try {
      await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
      await text(panel(page), "quá thời gian chờ"); await visible(reconcile(page));
      await verify(() => cancelButton(page).isDisabled());
      await reloadFixtureAdmin(page, origin, "/admin/orders"); await openOrder(page, 11); await visible(reconcile(page)); await reconcile(page).click();
      await visible(reconcile(page)); await verify(() => reconcile(page).isEnabled());
      assert.equal(await marker(page), "9007199254740993"); assert.ok(await cancelButton(page).isDisabled());
      assert.equal(cancelPosts(calls, 11).length, 1);
    } finally { gate.release(); }
  });
  await test([74], "cancel network failure retains marker", async () => {
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] }, cancel: () => ({ abort: true }) });
    await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
    await text(panel(page), "Mất kết nối"); await visible(reconcile(page));
    assert.equal(await marker(page), "9007199254740993"); assert.equal(cancelPosts(calls, 11).length, 1);
  });
  await test([75], "matching cancel rejection allows recovery after a verified sync", async () => {
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] }, cancel(id, history, _sid, uuid) {
      const code = "GHN_CANCEL_REJECTED"; const updated = row(id, { last_error_code: code }); history.set(id, [updated]);
      return cancelResult(updated, uuid, "REJECTED", code);
    }, reconcile(id, history) {
      const verified = row(id);
      history.set(id, [verified]); return ok(verified);
    } });
    await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
    await text(panel(page), "GHN đã từ chối"); await visible(reconcile(page));
    assert.equal(await marker(page), null); assert.ok(await creation(page).isDisabled());
    assert.ok(await option(page, "SHIPPING").isDisabled());
    await reconcile(page).click();
    await verify(() => option(page, "SHIPPING").isEnabled());
    assert.equal(cancelPosts(calls, 11).length, 1);
  });
  await test([76], "malformed CANCELLED response cannot clear marker", async () => {
    const { page } = await launch([order(11)], { history: { 11: [row(11)] },
      cancel: (id, _history, _sid, uuid) => cancelResult(row(id, { trang_thai_xu_ly: "CANCELLED", cancelled_at: null }),
        uuid, "CANCELLED", "GHN_CANCEL_CONFIRMED") });
    await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
    await text(panel(page), "thiếu dữ liệu xác minh"); await visible(reconcile(page));
    assert.equal(await marker(page), "9007199254740993");
  });
  await test([77], "shipping order with cancelled waybill cannot complete", async () => {
    const { page, calls } = await launch([order(11, { trang_thai: "SHIPPING" })], { history: { 11: [row(11, { trang_thai_xu_ly: "CANCELLED" })] } });
    await openOrder(page, 11); await visible(panel(page).getByText("Thời điểm xác nhận hủy"));
    assert.ok(await page
  .getByRole("combobox", {
    name: "Chọn trạng thái tiếp theo",
    exact: true,
  })
  .locator('option[value="COMPLETED"]')
  .isDisabled()); assert.ok(await creation(page).isDisabled());
    assert.equal(calls.filter(c => c.method === "PATCH").length, 0);
  });
  for (const [number, label, width, height] of [[78, "desktop", 1366, 950], [79, "tablet", 768, 1024], [80, "mobile", 390, 844]]) {
    await test([number], `cancel modal ${label} layout`, async () => {
      const { page } = await launch([order(11)], { viewport: { width, height }, history: { 11: [row(11)] } });
      await openOrder(page, 11); await openCancel(page);
      const dialog = page.getByRole("dialog", { name: "Xác nhận hủy vận đơn GHN" });
      assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      await page.screenshot({ path: resolve(output, `cancel-shipment-${label}.png`), animations: "disabled" });
      await button(page, "Quay lại").click();
    });
  }

  await test([81], "GHN PACKING cannot enter SHIPPING without an active shipment", async () => {
    const { page, calls } = await launch([order(11)]);
    await openOrder(page, 11); await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
    assert.ok(await option(page, "SHIPPING").isDisabled());
    assert.ok(await option(page, "CANCELLED").isEnabled());
    assert.equal(calls.filter(c => c.method === "PATCH").length, 0);
  });
  await test([82], "confirmed cancellation lets a BIGINT order return to PACKING and create a replacement", async () => {
    const id = "9007199254740993";
    const cancelled = row(id, { trang_thai_xu_ly: "CANCELLED" });
    const { page, calls } = await launch([order(id, { trang_thai: "SHIPPING" })], {
      history: { [id]: [cancelled] },
      create(orderId, history) {
        const replacement = row(orderId, { attempt_no: 2, ma_van_don: "9007199254740995", ghn_order_code: "FXNEW42" });
        history.set(orderId, [replacement, cancelled]);
        return ok(replacement, 201);
      },
    });
    await openOrder(page, id); await visible(panel(page).getByText("Thời điểm xác nhận hủy"));
    assert.ok(await option(page, "COMPLETED").isDisabled());
    await changeStatus(page, "PACKING");
    await verify(() => creation(page).isEnabled());
    await openConfirm(page); await confirm(page);
    await visible(panel(page).getByText("FXNEW42"));
    assert.deepEqual(calls.filter(c => c.method === "PATCH").map(c => [c.path, c.body]), [
      [`/api/orders/${id}/status`, { trang_thai: "PACKING", trang_thai_hien_tai: "SHIPPING" }],
    ]);
    postedOnce(calls, id);
    await text(page.locator(".orders-grand-total"), "183.000 ₫");
  });
  await test([83], "active, pending and absent shipment history blocks return to PACKING", async () => {
    for (const state of [null, "CREATED", "CANCELLING", "CANCEL_UNKNOWN"]) {
      const { page, calls } = await launch([order(11, { trang_thai: "SHIPPING" })], {
        history: { 11: state ? [row(11, { trang_thai_xu_ly: state })] : [] },
      });
      await openOrder(page, 11);
      if (state) await visible(reconcile(page));
      else await visible(panel(page).getByText("Chưa có lần tạo vận đơn nào."));
      assert.ok(await option(page, "PACKING").isDisabled());
      assert.equal(calls.filter(c => c.method === "PATCH").length, 0);
    }
  });
  await test([84], "unverified FAILED and inconsistent CANCELLED history fail closed", async () => {
    const failed = (last_error_code) => row(11, { trang_thai_xu_ly: "FAILED", last_error_code,
      ma_van_don: "9007199254740995", attempt_no: 2 });
    const cancelled = row(11, { trang_thai_xu_ly: "CANCELLED" });
    for (const [rows, allowed] of [
      [[cancelled, failed("GHN_SHIPMENT_REJECTED")], false],
      [[cancelled, failed(null)], false],
      [[{ ...cancelled, last_error_code: "GHN_CANCEL_UNCONFIRMED" }], false],
      [[{ ...cancelled, trang_thai_ghn: "picked" }], false],
      [[cancelled, failed("GHN_SHIPMENT_ADDRESS_UNVERIFIED")], true],
    ]) {
      const { page, calls } = await launch([order(11, { trang_thai: "SHIPPING" })], { history: { 11: rows } });
      await openOrder(page, 11);
      await verify(async () => await panel(page).getByText("Lần tạo 1", { exact: true }).count()
        || await panel(page).getByRole("alert").count());
      assert.equal(await option(page, "PACKING").isEnabled(), allowed);
      assert.equal(calls.filter(c => c.method === "PATCH").length, 0);
    }
  });
  await test([85], "older schema and non-GHN order retain normal delivery transitions", async () => {
    const { page, calls } = await launch([order(11, { shipping_quote_snapshot: null })], {
      get: () => fail(503, "SHIPMENT_SCHEMA_NOT_READY"),
    });
    await openOrder(page, 11); await visible(panel(page).getByRole("alert"));
    await changeStatus(page, "SHIPPING");
    await verify(() => option(page, "COMPLETED").isEnabled());
    assert.ok(await option(page, "PACKING").isDisabled());
    await changeStatus(page, "COMPLETED");
    assert.deepEqual(calls.filter(c => c.method === "PATCH").map(c => c.body.trang_thai), ["SHIPPING", "COMPLETED"]);
  });
  await test([86], "matching external cancellation clears the sync barrier and allows PACKING", async () => {
    const { page, calls } = await launch([order(11, { trang_thai: "SHIPPING" })], {
      history: { 11: [row(11, { trang_thai_ghn: "cancel" })] },
      reconcile(id, history) {
        const cancelled = row(id, { trang_thai_xu_ly: "CANCELLED" });
        history.set(id, [cancelled]); return ok(cancelled);
      },
    });
    await openOrder(page, 11); await reconcile(page).click();
    await visible(panel(page).getByText("Thời điểm xác nhận hủy"));
    await changeStatus(page, "PACKING");
    assert.equal(await marker(page), null);
    assert.equal(cancelPosts(calls, 11).length, 0);
    assert.equal(reconciles(calls, 11).length, 1);
  });
  await test([87], "a mismatched rejection and later CREATED do not clear the marker", async () => {
    const code = "GHN_CANCEL_REJECTED";
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] },
      cancel: (id, _history, _sid, uuid) => cancelResult(
        row(id, { ma_van_don: "9007199254740995", last_error_code: code }), uuid, "REJECTED", code),
      reconcileCancel: (id, _history, _sid, uuid) => cancelResult(row(id), uuid, "UNKNOWN", "GHN_CANCEL_UNCONFIRMED"),
    });
    await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
    await text(panel(page), "thiếu dữ liệu xác minh"); await reconcile(page).click();
    await text(panel(page), "Chưa xác nhận");
    assert.equal(await marker(page), "9007199254740993");
    assert.ok(await cancelButton(page).isDisabled());
    assert.equal(cancelPosts(calls, 11).length, 1);
  });
  await test([88], "two tabs share the barrier and require fresh history after it clears", async () => {
    const frozen = deferred();
    const fresh = deferred();
    const cancelGate = deferred();
    const { page, calls } = await launch([order(11, { trang_thai: "SHIPPING" })], {
      history: { 11: [row(11)] },
      async get(id, history) {
        const rows = history.get(id);
        if (holdOldHistory) { holdOldHistory = false; staleStarted = true; await frozen.wait; }
        if (holdNewHistory && rows[0].trang_thai_xu_ly === "CANCELLED") { newStarted = true; await fresh.wait; }
        return ok(rows);
      },
      async cancel(id, history, _sid, uuid) {
        await cancelGate.wait;
        const cancelled = row(id, { trang_thai_xu_ly: "CANCELLED" });
        history.set(id, [cancelled]); return cancelResult(cancelled, uuid, "CANCELLED", "GHN_CANCEL_CONFIRMED");
      },
    });
    let holdOldHistory = false, holdNewHistory = false, staleStarted = false, newStarted = false;
    const second = await page.context().newPage();
    await loginFixtureAdmin(second, origin, "/admin/orders");
    try {
      await openOrder(page, 11); await openOrder(second, 11); await visible(cancelButton(second));
      holdOldHistory = true;
      await button(second, "Tải lại lịch sử").click();
      await verify(() => staleStarted);
      await openCancel(page); await cancelConfirm(page).click();
      await verify(() => cancelPosts(calls, 11).length === 1);
      await verify(() => statusSelect(second).isDisabled());
      holdNewHistory = true;
      cancelGate.release();
      await verify(() => newStarted);
      frozen.release();
      assert.ok(await option(second, "PACKING").isDisabled());
      fresh.release();
      await verify(() => option(second, "PACKING").isEnabled());
      await visible(panel(second).getByText("Thời điểm xác nhận hủy"));
      assert.equal(await marker(second), null);
      assert.equal(cancelPosts(calls, 11).length, 1);
    } finally {
      cancelGate.release(); frozen.release(); fresh.release(); await second.close();
    }
  });
  await test([89], "a late response only releases its own marker, including for the same shipment", async () => {
    const response = deferred();
    const code = "GHN_CANCEL_REJECTED";
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] },
      async cancel(id, _history, _sid, uuid) {
        await response.wait;
        return cancelResult(row(id, { last_error_code: code }), uuid, "REJECTED", code);
      },
    });
    const second = await page.context().newPage();
    await loginFixtureAdmin(second, origin, "/admin/orders");
    try {
      await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
      await verify(() => cancelPosts(calls, 11).length === 1);
      await second.evaluate(({ key, requestIds }) => {
        for (const [index, shipmentId] of ["9007199254740993", "9007199254740995"].entries()) {
          const requestId = requestIds[index];
          localStorage.setItem(key + ":" + requestId, JSON.stringify({ orderId: "11", shipmentId, requestId }));
        }
      }, { key: cancelKey, requestIds: [randomUUID(), randomUUID()] });
      response.release();
      await text(panel(page), "GHN đã từ chối");
      assert.deepEqual((await markers(page)).sort(), ["9007199254740993", "9007199254740995"]);
      assert.ok(await creation(page).isDisabled());
    } finally {
      response.release(); await second.close();
    }
  });
  await test([90], "stale history with another cancelled shipment cannot clear the current marker", async () => {
    const newest = row(11, { ma_van_don: "9007199254740995", attempt_no: 2 });
    const old = row(11, { trang_thai_xu_ly: "CANCELLED" });
    const { page, calls } = await launch([order(11, { trang_thai: "SHIPPING" })], {
      history: { 11: [newest, old] },
      cancel(id, history, _sid, uuid) {
        history.set(id, [old]); return cancelResult(old, uuid, "CANCELLED", "GHN_CANCEL_CONFIRMED");
      },
    });
    await openOrder(page, 11); await openCancel(page, 2); await cancelConfirm(page).click();
    await text(panel(page), "thiếu dữ liệu xác minh");
    await visible(panel(page).getByText("Thời điểm xác nhận hủy"));
    assert.equal(await marker(page), "9007199254740995");
    assert.ok(await option(page, "PACKING").isDisabled());
    assert.equal(cancelPosts(calls, 11).length, 1);
  });
  await test([91], "matching Cancel success and stale CREATED history keep the return blocked", async () => {
    const cancelled = row(11, { trang_thai_xu_ly: "CANCELLED" });
    const { page, calls, history } = await launch([order(11, { trang_thai: "SHIPPING" })], {
      history: { 11: [row(11)] },
      cancel: (_id, _history, _sid, uuid) => cancelResult(cancelled, uuid, "CANCELLED", "GHN_CANCEL_CONFIRMED"),
    });
    await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
    await text(panel(page), "Cần tải lịch sử để xác minh kết quả hủy vận đơn.");
    await visible(reconcile(page));
    assert.equal(await marker(page), "9007199254740993");
    assert.ok(await option(page, "PACKING").isDisabled());
    assert.equal(await panel(page).getByText(/GHN đã xác nhận hủy vận đơn/).count(), 0);
    history.set("11", [cancelled]);
    await button(page, "Tải lại lịch sử").click();
    await verify(() => option(page, "PACKING").isEnabled());
    assert.equal(await marker(page), null);
    assert.equal(cancelPosts(calls, 11).length, 1);
  });

  const attemptReconciles = (calls) => calls.filter(call => call.method === "POST" && call.path.includes("/cancel-attempts/"));
  const attemptReads = (calls) => calls.filter(call => call.method === "GET" && call.path.includes("/cancel-attempts/"));
  await test([92], "missing request remains locked until an explicit fence blocks late delivery", async () => {
    const lateDelivery = deferred();
    let admitted = 0, delayedResult;
    const { page, calls } = await launch([order(11)], { timeout: 250, history: { 11: [row(11)] },
      async cancel(id, _history, _sid, uuid, attempts) {
        await lateDelivery.wait;
        delayedResult = attempts.get(uuid)?.result;
        if (!delayedResult) admitted++;
        return delayedResult ?? cancelResult(row(id), uuid, "UNKNOWN", "GHN_CANCEL_UNCONFIRMED");
      },
      reconcileCancel: (id, _history, _sid, uuid) => cancelResult(row(id), uuid, "NOT_SENT", "CANCEL_REQUEST_FENCED"),
    });
    try {
      await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
      await text(panel(page), "quá thời gian chờ");
      const [{ requestId }] = await trackedMarkers(page);
      assert.equal(requestId, cancelPosts(calls, 11)[0].body.cancel_request_id);
      await reloadFixtureAdmin(page, origin, "/admin/orders"); await openOrder(page, 11); await visible(reconcile(page));
      await verify(() => attemptReads(calls).some(c => c.path.endsWith(requestId)));
      assert.equal(await marker(page), "9007199254740993");
      assert.equal(attemptReconciles(calls).length, 0);
      await reconcile(page).click();
      await text(panel(page), "chưa được gửi tới GHN");
      await verify(async () => await marker(page) === null);
      assert.ok(attemptReconciles(calls)[0].path.endsWith(requestId + "/reconcile"));
      lateDelivery.release();
      await verify(() => delayedResult?.json.cancel_attempt.status === "NOT_SENT");
      assert.equal(admitted, 0);
      assert.equal(cancelPosts(calls, 11).length, 1);
    } finally { lateDelivery.release(); }
  });
  await test([93], "refresh reads the rejection persisted before losing the Cancel response", async () => {
    let serveProof = false;
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] },
      cancel(id, history, sid, uuid, attempts) {
        const rejected = row(id, { last_error_code: "GHN_CANCEL_REJECTED" });
        history.set(id, [rejected]);
        attempts.set(uuid, { id, sid, result: cancelResult(rejected, uuid, "REJECTED", "GHN_CANCEL_REJECTED") });
        return { abort: true };
      },
      getCancelAttempt() {
        return serveProof ? undefined : fail(503, "SHIPMENT_CANCEL_RESULT_UNCONFIRMED");
      },
    });
    await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
    await text(panel(page), "Mất kết nối");
    assert.equal(await marker(page), "9007199254740993");
    serveProof = true;
    await reloadFixtureAdmin(page, origin, "/admin/orders"); await openOrder(page, 11);
    await text(panel(page), "GHN đã từ chối");
    assert.equal(await marker(page), null);
    assert.equal(attemptReconciles(calls).length, 0);
    assert.equal(cancelPosts(calls, 11).length, 1);
  });
  await test([94], "wrong UUID and contradictory NOT_SENT evidence retain the exact marker", async () => {
    const wrongRequest = randomUUID();
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] },
      cancel(id, _history, _sid, uuid) {
        return cancelResult(row(id), uuid, "NOT_SENT", "CANCEL_REQUEST_FENCED", { cancel_request_id: wrongRequest });
      },
      reconcileCancel(id, _history, _sid, uuid) {
        return cancelResult(row(id), uuid, "NOT_SENT", "CANCEL_REQUEST_FENCED", { dispatch_authorized_at: attemptDate });
      },
    });
    await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
    await text(panel(page), "thiếu dữ liệu xác minh");
    const [{ requestId }] = await trackedMarkers(page);
    assert.notEqual(requestId, wrongRequest);
    await reconcile(page).click();
    await verify(() => attemptReconciles(calls).length === 1);
    await text(panel(page), "thiếu dữ liệu xác minh");
    assert.equal((await trackedMarkers(page))[0].requestId, requestId);
    assert.ok(await cancelButton(page).isDisabled());
    assert.equal(cancelPosts(calls, 11).length, 1);
  });
  await test([95], "simultaneous tab confirmations admit only one provider operation", async () => {
    const complete = deferred();
    let admitted = 0;
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] },
      async cancel(id, history, _sid, uuid) {
        if (admitted) return fail(409, "SHIPMENT_CANCEL_INELIGIBLE");
        admitted++;
        await complete.wait;
        const cancelled = row(id, { trang_thai_xu_ly: "CANCELLED" });
        history.set(id, [cancelled]); return cancelResult(cancelled, uuid, "CANCELLED", "GHN_CANCEL_CONFIRMED");
      },
      reconcileCancel(id, history, _sid, uuid, existing) {
        return existing ?? cancelResult(history.get(id)[0], uuid, "NOT_SENT", "CANCEL_REQUEST_FENCED");
      },
    });
    const second = await page.context().newPage();
    await loginFixtureAdmin(second, origin, "/admin/orders");
    try {
      await openOrder(page, 11); await openOrder(second, 11);
      await openCancel(page); await openCancel(second);
      await Promise.all([cancelConfirm(page).evaluate(el => el.click()), cancelConfirm(second).evaluate(el => el.click())]);
      await verify(() => admitted === 1);
      assert.equal(await marker(second), "9007199254740993");
      complete.release();
      await visible(panel(page).getByText("Thời điểm xác nhận hủy"));
      if (cancelPosts(calls, 11).length === 2) {
        const verifyCancel = page.getByRole("button", { name: "Đối soát kết quả hủy lần tạo 1" });
        await verifyCancel.click();
      }
      await verify(() => creation(page).isEnabled());
      assert.equal(await marker(page), null);
      assert.equal(admitted, 1);
      assert.ok(cancelPosts(calls, 11).length >= 1 && cancelPosts(calls, 11).length <= 2);
    } finally { complete.release(); await second.close(); }
  });
  await test([96], "legacy marker requires verified shipment cancellation and never invents a UUID", async () => {
    let cancelled = false;
    const { page, calls } = await launch([order(11)], { history: { 11: [row(11)] },
      reconcile(id, history) {
        const result = row(id, cancelled ? { trang_thai_xu_ly: "CANCELLED" } : {});
        history.set(id, [result]); return ok(result);
      },
    });
    await page.evaluate(key => localStorage.setItem(key, "9007199254740993"), cancelKey);
    await reloadFixtureAdmin(page, origin, "/admin/orders"); await openOrder(page, 11);
    await reconcile(page).click();
    await text(panel(page), "chưa có đủ bằng chứng");
    assert.equal(await marker(page), "9007199254740993");
    assert.deepEqual(await trackedMarkers(page), []);
    cancelled = true;
    await reconcile(page).click();
    await verify(() => creation(page).isEnabled());
    assert.equal(await marker(page), null);
    assert.equal(attemptReads(calls).length + attemptReconciles(calls).length + cancelPosts(calls, 11).length, 0);
  });
  await test([97], "a backend missing migration 009 cannot supply cancellation proof", async () => {
    const legacy = () => fail(503, "SHIPMENT_CANCEL_SCHEMA_NOT_READY");
    const { page, calls } = await launch([order(11)], {
      history: { 11: [row(11)] }, cancel: legacy, getCancelAttempt: legacy, reconcileCancel: legacy,
    });
    await openOrder(page, 11); await openCancel(page); await cancelConfirm(page).click();
    await text(panel(page), "Cơ sở dữ liệu chưa sẵn sàng");
    await reloadFixtureAdmin(page, origin, "/admin/orders"); await openOrder(page, 11); await reconcile(page).click();
    await text(panel(page), "Cơ sở dữ liệu chưa sẵn sàng");
    assert.equal(await marker(page), "9007199254740993");
    assert.ok(await statusSelect(page).isDisabled());
    assert.equal(cancelPosts(calls, 11).length, 1);
  });
  await test([98], "exact attempt remains actionable when stale history omits the waybill", async () => {
    const uuid = randomUUID();
    const sid = "9007199254740993";
    const { page, calls } = await launch([order(11)], {
      reconcileCancel: (id, _history, _sid, requestId) => cancelResult(row(id), requestId, "NOT_SENT", "CANCEL_REQUEST_FENCED"),
    });
    await page.evaluate(({ key, sid, requestId }) => localStorage.setItem(key + ":" + requestId,
      JSON.stringify({ orderId: "11", shipmentId: sid, requestId })), { key: cancelKey, sid, requestId: uuid });
    await reloadFixtureAdmin(page, origin, "/admin/orders"); await openOrder(page, 11);
    await button(page, `Đối soát yêu cầu hủy vận đơn #${sid}`).click();
    await text(panel(page), "chưa được gửi tới GHN");
    assert.equal(await marker(page), null);
    assert.equal(cancelPosts(calls, 11).length, 0);
    assert.equal(attemptReconciles(calls).length, 1);
    assert.ok(attemptReconciles(calls)[0].path.endsWith(uuid + "/reconcile"));
  });
  await test([99], "failed marker writes block Create and Cancel before the browser sends a POST", async () => {
    for (const action of ["create", "cancel"]) {
      const { page, calls } = await launch([order(11)], { storageFailure: "write",
        history: { 11: action === "cancel" ? [row(11)] : [] } });
      await openOrder(page, 11);
      if (action === "create") { await openConfirm(page); await confirm(page); }
      else { await openCancel(page); await cancelConfirm(page).click(); }
      await text(panel(page).getByRole("alert"), "Trình duyệt chưa cho phép lưu trạng thái");
      assert.equal(calls.filter(c => c.method === "POST" && c.path.includes("/shipments")).length, 0);
    }
  });
  await test([100], "unreadable cancellation storage blocks status updates and write actions", async () => {
    const { page, calls } = await launch([order(11)], { storageFailure: "read", history: { 11: [row(11)] } });
    await openOrder(page, 11); await visible(cancelButton(page));
    await text(panel(page), "Trình duyệt chưa cho phép lưu trạng thái");
    assert.ok(await creation(page).isDisabled());
    assert.ok(await reconcile(page).isDisabled());
    assert.ok(await cancelButton(page).isDisabled());
    assert.ok(await statusSelect(page).isDisabled());
    assert.equal(calls.filter(c => c.method === "POST" || c.method === "PATCH").length, 0);
  });
  await test([101], "disabled Production writes report a definite rejection and leave sync available", async () => {
    const production = row(11, { environment: "PRODUCTION" });
    const { page, calls } = await launch([order(11, { shipping_quote_snapshot: { ...quote, environment: "PRODUCTION" } })],
      { history: { 11: [production] }, cancel: () => fail(503, "GHN_PRODUCTION_WRITE_DISABLED") });
    await openOrder(page, 11);
    await openCancel(page);
    await cancelConfirm(page).click();
    await text(panel(page), "Chưa bật quyền tạo và hủy vận đơn GHN Production");
    assert.equal(await marker(page), null);
    assert.ok(!await reconcile(page).isDisabled());
    assert.equal(cancelPosts(calls, 11).length, 1);
  });
  await test([68], "shipment requests stay on fixture API and only Cancel carries a UUID", async () => {
    assert.deepEqual(attemptedGhn, []);
    assert.deepEqual(apiMismatches, []);
    assert.ok(allCalls.filter(call => call.path.includes("/shipments")).every(call => call.authenticated));
    assert.ok(allCalls.filter(call => call.path.includes("/shipments") && call.method === "POST")
      .every(call => call.path.endsWith("/cancel")
        ? Object.keys(call.body).length === 1 && uuidPattern.test(call.body.cancel_request_id)
        : JSON.stringify(call.body) === "{}"));
  });
} finally {
  await context?.close();
  await browser.close();
  await new Promise(resolve => http.close(resolve));
  console.log(`BROWSER MOCK ${total}/101`);
  if (total !== 101) process.exitCode = 1;
}

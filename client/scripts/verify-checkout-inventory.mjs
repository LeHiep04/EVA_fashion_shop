import { fixtureIdentity, selectFixtureCustomer, mockFixtureAuth, loginFixtureAdmin } from "./browser-session-fixture.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [dist, playwright, chrome] = process.argv.slice(2);
assert.ok(dist && playwright && chrome, "Usage: node verify-checkout-inventory.mjs <dist with VITE_API_URL=/api> <playwright index> <Chrome>");
const require = createRequire(new URL("../../server/package.json", import.meta.url));
const express = require("express");
const { chromium } = await import(pathToFileURL(resolve(playwright)).href);
const app = express();
app.use("/api", (_req, res) => res.sendStatus(503));
app.use(express.static(resolve(dist)));
app.get("*", (_req, res) => res.sendFile(resolve(dist, "index.html")));
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--disable-background-networking", "--no-first-run"] });

const fixtureCart = [{ product: { ma_sp: 40, ten_sp: "Áo mẫu", gia: 150000, hinh_anh: "" },
  variant: { ma_bien_the: 40, so_luong_ton: 10, ten_mau: "Trắng", ten_size: "M", sku: "FX-40" }, quantity: 1 }];
const pricing = { ma_voucher: null, voucher: null, tam_tinh: 150000, tien_giam: 0, phi_van_chuyen: 0, tong_tien: 150000,
  free_shipping: { threshold: 500000, remaining: 350000 }, flash_sale_shortages: [],
  chi_tiet: [{ ma_bien_the: 40, ten_san_pham: "Áo mẫu", sku: "FX-40", so_luong: 1, don_gia: 150000, thanh_tien: 150000, ma_flash_sale: null }] };
const address = { ma_dia_chi: 1, mac_dinh: 1, nguoi_nhan: "Người nhận mẫu", so_dien_thoai: "0900000000",
  dia_chi_chi_tiet: "Địa chỉ mẫu", phuong_xa: "Phường mẫu", quan_huyen: "Quận mẫu", tinh_thanh: "Thành phố mẫu" };
const receipt = { ma_dh: 55, tong_tien: 150000, trang_thai: "PENDING", phuong_thuc: "COD", replayed: true };
const inventory = { ma_bien_the: 40, ma_sp: 40, ten_sp: "Áo mẫu", ten_mau: "Trắng", ten_size: "M", sku: "FX-40", so_luong_ton: 10, stock_version: "8" };

async function fixture({ token = "customer-a", method = "COD" } = {}) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  const identities = token === "admin-fixture"
    ? [fixtureIdentity(token, "ADMIN", 11)]
    : [fixtureIdentity("customer-a", "CUSTOMER", 11), fixtureIdentity("customer-b", "CUSTOMER", 12)];
  if (token !== "admin-fixture") await selectFixtureCustomer(context, origin, token);
  await context.addInitScript(({ fixtureCart }) => {
    if (!localStorage.getItem("eva_cart")) localStorage.setItem("eva_cart", JSON.stringify(fixtureCart));
  }, { fixtureCart });
  const orders = [], recoveries = [], updates = [];
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (await mockFixtureAuth(route, identities)) return;
    const ok = data => route.fulfill({ json: { success: true, data } });
    const key = request.headers()["idempotency-key"];
    const auth = request.headers().authorization;
    switch (url.pathname) {
      case "/api/vouchers/quote": return ok(pricing);
      case "/api/vouchers/flash-sale": return route.fulfill({ json: { data: null, price_version: "[]", quota_version: "[]" } });
      case "/api/checkout/addresses": return route.fulfill({ json: { success: true, data: [address], capabilities: {
        shipping_checkout_enabled: false, require_standardized: false, schema_ready: false,
      } } });
      case "/api/checkout":
        orders.push({ key, auth, body: request.postDataJSON() });
        return orders.length === 1 ? route.abort("failed") : ok(receipt);
      case "/api/checkout/recover":
        recoveries.push({ key, auth });
        return ok(method === "BANKING" ? { ...receipt, ma_dh: "55", phuong_thuc: "BANKING" } : receipt);
      case "/api/inventory": return ok([updates.length ? { ...inventory, so_luong_ton: 7, stock_version: "9" } : inventory]);
      case "/api/inventory/stats": return ok({ tong_bien_the: 1, con_hang: 1, sap_het: 0, het_hang: 0, tong_so_luong: 10 });
      case "/api/inventory/40":
        updates.push(request.postDataJSON());
        return route.fulfill({ status: 409, json: { success: false, code: "STOCK_VERSION_CONFLICT" } });
      default: return route.fulfill({ status: 404, json: { success: false } });
    }
  });
  return { context, page, orders, recoveries, updates };
}

const named = (page, name) => page.getByRole("button", { name, exact: true });
const submit = page => named(page, "XÁC NHẬN ĐẶT HÀNG");
const recover = page => named(page, "Kiểm tra lượt đặt");

try {
  {
    const { context, page, orders } = await fixture();
    try {
      await page.goto(origin + "/checkout");
      await submit(page).click({ trial: true });
      await submit(page).evaluate(button => { button.click(); button.click(); });
      await recover(page).waitFor();
      assert.equal(orders.length, 1);
      assert.match(orders[0].key, /^[a-f0-9-]{36}$/);
      assert.equal(await page.evaluate(() => localStorage.getItem("eva_checkout_intent:11")), orders[0].key);
      assert.equal(await submit(page).isDisabled(), true);
      await named(page, "Gửi lại cùng lượt đặt").click();
      await page.waitForURL("**/orders/55");
      assert.equal(orders.length, 2);
      assert.deepEqual(orders[1], orders[0]);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("eva_cart")).length), 1);
      console.log("PASS UI-01 network failure, same-key retry, submission guard and cart preservation");
    } finally { await context.close(); }
  }
  {
    const { context, page, orders, recoveries } = await fixture();
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(origin + "/checkout");
      await submit(page).click();
      await recover(page).waitFor();
      await selectFixtureCustomer(context, origin, "customer-b");
      await page.reload();
      await submit(page).waitFor();
      assert.equal(await recover(page).count(), 0);
      assert.equal(recoveries.length, 0);
      await selectFixtureCustomer(context, origin, "customer-a");
      await page.evaluate(() => {
        const cart = JSON.parse(localStorage.getItem("eva_cart"));
        cart[0].quantity = 3;
        localStorage.setItem("eva_cart", JSON.stringify(cart));
      });
      await page.reload();
      await recover(page).click();
      await page.waitForURL("**/orders/55");
      assert.deepEqual(recoveries, [{ key: orders[0].key, auth: "Bearer customer-a" }]);
      assert.equal(orders.length, 1);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("eva_cart"))[0].quantity), 3);
      console.log("PASS UI-02 mobile refresh, owner isolation, recovery route and newer cart preservation");
    } finally { await context.close(); }
  }
  {
    const { context, page, recoveries } = await fixture({ method: "BANKING" });
    try {
      const key = randomUUID();
      await context.addInitScript(key => localStorage.setItem("eva_checkout_intent:11", key), key);
      await page.goto(origin + "/checkout");
      await recover(page).click();
      await page.waitForURL("**/checkout/sepay/55");
      assert.deepEqual(recoveries, [{ key, auth: "Bearer customer-a" }]);
      console.log("PASS UI-03 recovered SePay order reopens the original payment screen");
    } finally { await context.close(); }
  }
  {
    const { context, page, updates } = await fixture({ token: "admin-fixture" });
    try {
      await loginFixtureAdmin(page, origin, "/admin/inventory");
      const quantity = page.getByRole("spinbutton");
      const save = named(page, "Lưu");
      await quantity.fill("12");
      await save.click();
      await page.getByText(/Tồn kho vừa thay đổi/u).waitFor();
      assert.deepEqual(updates, [{ so_luong_ton: 12, stock_version: "8" }]);
      assert.equal(await save.isDisabled(), true);
      await named(page, "Làm mới").click();
      await quantity.waitFor();
      assert.equal(await quantity.inputValue(), "7");
      assert.equal(updates.length, 1);
      console.log("PASS UI-04 inventory 409, stale save disabled, refresh reads current stock without retrying");
    } finally { await context.close(); }
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}

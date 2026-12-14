import { fixtureIdentity, selectFixtureCustomer, mockFixtureAuth, loginFixtureAdmin } from "./browser-session-fixture.mjs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [distPath, playwrightPath, chromePath] = process.argv.slice(2);
assert.ok(distPath && playwrightPath && chromePath,
  "Usage: node client/scripts/verify-tryon-browser.mjs <dist built with VITE_API_URL=/api and VITE_TRYON_ENABLED=true> <playwright-core index.mjs> <chrome>");
const require = createRequire(new URL("../../server/package.json", import.meta.url));
const express = require("express");
const sharp = require("sharp");
const { chromium } = await import(pathToFileURL(resolve(playwrightPath)).href);
const image = await sharp({ create: { width: 96, height: 128, channels: 3, background: "red" } }).jpeg().toBuffer();
const upload = { name: "fixture.jpg", mimeType: "image/jpeg", buffer: image };
const dist = resolve(distPath);
const site = express();
site.use("/api", (_req, res) => res.sendStatus(503));
site.use(express.static(dist));
site.get("*", (_req, res) => res.sendFile(resolve(dist, "index.html")));
const server = site.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = `http://127.0.0.1:${server.address().port}`;

const quota = {
  canSubmit: true, consentVersion: "fixture-1", quotaDay: "2026-12-12", resetsAt: "2026-12-12T17:00:00Z",
  customer: { limit: 3, held: 0, counted: 0, remaining: 3 },
  global: { limit: 20, held: 0, counted: 0, remaining: 20 },
};
const job = {
  id: "2c0be762-c467-4137-9d3a-4799ca5110e2", state: "PROCESSING", quotaState: "HELD", quotaDay: quota.quotaDay,
  createdAt: "2026-12-12T10:00:00Z", updatedAt: "2026-12-12T10:00:00Z", pollAfterMs: 2000,
  errorCode: null, historyId: null,
};
const product = {
  ma_sp: 1, ten_sp: "Sản phẩm mẫu", ten_dm: "Quần", gia: 200000,
  images: [{ ma_anh: 1, url_anh: "/fixture.jpg", la_anh_chinh: 1 }],
  variants: [
    { ma_bien_the: 1, ma_size: 1, ten_size: "S", ma_mau: 1, ten_mau: "Đỏ", so_luong_ton: 3 },
    { ma_bien_the: 2, ma_size: 2, ten_size: "M", ma_mau: 1, ten_mau: "Đỏ", so_luong_ton: 3 },
  ],
};
const selectCategory = "#tryon-category-select";
const selectPhotoType = "#tryon-photo-type-select";
const storageKey = "eva:try-on:1:1";
const success = data => ({ success: true, data });

async function scenario(browser, { role = "CUSTOMER", viewport, acceptFirst = false, complete = false } = {}, run) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block" });
  const identity = fixtureIdentity("test-only", role, 1);
  if (role === "CUSTOMER") await selectFixtureCustomer(context, origin, identity.token);
  const posts = [], lookups = [];
  const current = complete ? { ...job, state: "SUCCEEDED", quotaState: "COUNTED", historyId: job.id } : job;
  await context.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/fixture.jpg") return route.fulfill({ contentType: "image/jpeg", body: image });
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (await mockFixtureAuth(route, [identity])) return;
    const ok = data => route.fulfill({ json: success(data) });
    switch (url.pathname) {
    case "/api/vouchers/flash-sale":
      return ok({
        server_time: Date.now(),
        price_version: "[]",
        quota_version: "[]",
        next_change_at: null,
        campaigns: [],
      });

    case "/api/products/1":
      return ok(product);
      case "/api/try-on/quota": return ok(quota);
      case "/api/try-on": {
        const body = await new Request(req.url(), {
          method: "POST", headers: req.headers(), body: req.postDataBuffer(),
        }).formData();
        const photo = body.get("userImage");
        body.delete("userImage");
        posts.push({ key: req.headers()["idempotency-key"], fields: Object.fromEntries(body),
          image: Buffer.from(await photo.arrayBuffer()) });
        if (posts.length === 1) return route.abort();
        return route.fulfill({ status: 202, json: success(current) });
      }
      case "/api/try-on/requests/by-key":
        lookups.push(req.headers()["idempotency-key"]);
        if (acceptFirst || posts.length > 1) return ok(current);
        return route.fulfill({ status: 404, json: { code: "TRYON_JOB_NOT_FOUND" } });
      case "/api/try-on/requests/" + job.id: return ok(current);
      case "/api/try-on/history/" + job.id + "/image":
        return route.fulfill({ contentType: "image/jpeg", body: image });
      default: return ok(null);
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", error => {
    console.error("[BROWSER ERROR]", error.message);
  });

  page.on("response", response => {
    if (response.url().includes("/api/")) {
      console.log(
        "[API]",
        response.status(),
        new URL(response.url()).pathname
      );
    }
  });
  try { await run(page, posts, lookups); } finally { await context.close(); }
}

async function checkLocked(page) {
  assert.equal(await page.locator(selectCategory).isDisabled(), true);
  assert.equal(await page.locator(selectPhotoType).isDisabled(), true);
  assert.equal(await page.locator(selectCategory).inputValue(), "one-pieces");
  assert.equal(await page.locator(selectPhotoType).inputValue(), "model");
}

async function start(page) {
  const productResponse = page.waitForResponse(
    response =>
      new URL(response.url()).pathname === "/api/products/1" &&
      response.status() === 200,
    { timeout: 15000 }
  );

  try {
    await Promise.all([
      productResponse,
      page.goto(origin + "/products/1"),
    ]);

    await page.getByRole("heading", {
      name: "Sản phẩm mẫu",
      exact: true,
    }).waitFor();

    await page.locator(".tryon-trigger-btn").waitFor();

    await page.getByRole("button", {
      name: "M",
      exact: true,
    }).click();
  } catch (error) {
    console.log("[DEBUG URL]", page.url());
    console.log("[DEBUG BODY]", await page.locator("body").innerText());

    await page.screenshot({
      path: "../backup/tryon-start-debug.png",
      fullPage: true,
    });

    throw error;
  }

  await page.locator(".tryon-trigger-btn").click();

  assert.equal(
    await page.locator(selectCategory).inputValue(),
    "bottoms"
  );

  assert.equal(
    await page.locator(selectPhotoType).inputValue(),
    "auto"
  );

  await page.locator(selectCategory).selectOption("one-pieces");
  await page.locator(selectPhotoType).selectOption("model");

  await page.getByLabel("Chọn ảnh cá nhân").setInputFiles(upload);

  await page.getByRole("checkbox", {
    name: /Tôi đồng ý/
  }).check();

  await page.getByRole("button", {
    name: "Bắt đầu thử đồ ảo"
  }).click();

  await checkLocked(page);
}

let browser;
try {
  browser = await chromium.launch({ executablePath: chromePath, headless: true,
    args: ["--disable-background-networking", "--no-first-run"] });
  await scenario(browser, { acceptFirst: true }, async (page, posts, lookups) => {
    await start(page);
    await page.getByRole("heading", { name: /AI đang mặc thử/ }).waitFor();
    await page.reload();

    try {
      await page.getByRole("heading", {
        name: /AI đang mặc thử/
      }).waitFor();
    } catch (error) {
      console.log("[DEBUG URL]", page.url());

      console.log(
        "[DEBUG BODY]",
        await page.locator("body").innerText()
      );

      console.log(
        "[DEBUG STORAGE KEYS]",
        await page.evaluate(() => Object.keys(sessionStorage))
      );

      await page.screenshot({
        path: "../backup/tryon-reload-debug.png",
        fullPage: true,
      });

      throw error;
    }
    await checkLocked(page);
    assert.equal(posts.length, 1);
    assert.equal(lookups[0], posts[0].key);
    assert.equal(posts[0].fields.category, "one-pieces");
    assert.equal(posts[0].fields.garmentPhotoType, "model");
  });
  console.log("PASS: dropdown inference, submission and reload of an accepted request");

  await scenario(browser, { viewport: { width: 390, height: 844 } }, async (page, posts, lookups) => {
    await start(page);
    await page.getByRole("alert").getByText(/Chưa xác nhận/).waitFor();
    assert.ok(await page.evaluate(key => sessionStorage.getItem(key), storageKey));
    await page.reload();
    await page.locator(selectCategory).waitFor();
    await checkLocked(page);
    await page.getByRole("button", { name: /chọn lại đúng ảnh/i }).waitFor({ timeout: 35000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await checkLocked(page);
    await page.getByLabel("Chọn ảnh cá nhân").setInputFiles(upload);
    await page.getByRole("checkbox", { name: /Tôi đồng ý/ }).check();
    await page.getByRole("button", { name: /gửi lại cùng yêu cầu/i }).click();
    await page.getByRole("heading", { name: /AI đang mặc thử/ }).waitFor();
    assert.equal(posts.length, 2);
    assert.equal(posts[0].fields.variantId, "2");
    assert.deepEqual(posts[1], posts[0]);
    assert.ok(lookups.length >= 5);
    assert.ok(lookups.every(key => key === posts[0].key));
    await checkLocked(page);
  });
  console.log("PASS: mobile reload after a missing admission resends the same multipart payload and key");

  await scenario(browser, { acceptFirst: true, complete: true }, async page => {
    await start(page);
    await page.getByRole("slider", { name: /thanh kéo so sánh/i }).waitFor();
    await page.getByRole("button", { name: /xem song song/i }).click();
    await page.locator(".tryon-side-by-side").waitFor();
    assert.equal(await page.locator(".tryon-side-by-side img").count(), 2);
    assert.equal(await page.getByRole("link", { name: "Xem lịch sử thử đồ" }).getAttribute("href"), "/try-on/history");
  });
  console.log("PASS: comparison modes and private history entry render for a completed result");

  for (const role of ["ADMIN", "CUSTOMER"]) {
    await scenario(browser, { role }, async page => {
      if (role === "ADMIN") await loginFixtureAdmin(page, origin, "/products/1");
      else await page.goto(origin + "/products/1");
      await page.getByRole("button", { name: "Tùy chọn tài khoản" }).click();
      await page.locator(".account-dropdown").waitFor();
      const link = page.getByRole("link", { name: "Quản lý sản phẩm" });
      assert.equal(await link.count(), role === "ADMIN" ? 1 : 0);
      assert.equal(await page.locator(".tryon-trigger-btn").count(), role === "CUSTOMER" ? 1 : 0);
      if (role === "ADMIN") assert.equal(await link.getAttribute("href"), "/admin/products");
      const alignment = await page.locator(".account-dropdown :is(.account-logout, .account-dropdown-link)")
        .evaluateAll(elements => elements.every(element => getComputedStyle(element).textAlign === "left" &&
          Math.abs(element.querySelector("svg").getBoundingClientRect().left - element.getBoundingClientRect().left) < 1));
      assert.equal(alignment, true);
    });
    console.log(`PASS: left-aligned ${role} account dropdown and role-gated actions`);
  }
  console.log("5 PASS / 0 FAIL / 0 SKIP");
} finally {
  await browser?.close();
  await new Promise(close => server.close(close));
}

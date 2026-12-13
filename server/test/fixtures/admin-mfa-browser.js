import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import QRCode from "qrcode";
import { fixtureGrant, fixtureOtp } from "./admin-mfa.js";

const root = fileURLToPath(new URL("../../../client", import.meta.url));
const report = fileURLToPath(new URL("../../../backup/security-remediation/group-1b/screenshots", import.meta.url));
const codeMask = ".mfa-code-list code{visibility:hidden}.mfa-code-list li{position:relative}.mfa-code-list li::after{content:'••••••••-••••••••-••••••••-••••••••';position:absolute;inset:8px 10px}";
const keyMask = ".mfa-manual code{visibility:hidden}.mfa-manual p::after{content:'　[Khóa fixture đã che]';color:#65343d}";
const adminCapture = ".admin-layout:has(.mfa-security){height:auto;min-height:100vh;overflow:visible}.admin-layout:has(.mfa-security) .admin-main{overflow:visible}";

export async function verifyMfaBrowser({ apiOrigin, admin, password, id }) {
  const { chromium } = await import(pathToFileURL(resolve(process.env.EVA_MFA_PLAYWRIGHT_MODULE)).href);
  const vite = await import(pathToFileURL(join(root, "node_modules/vite/dist/node/index.js")).href);
  const tmp = await realpath(tmpdir());
  const buildRoot = await mkdtemp(join(tmp, "eva-mfa-ui-"));
  const config = {
    root, envDir: false, logLevel: "error", build: { outDir: join(buildRoot, "dist") },
    preview: { host: "127.0.0.1", port: 0 },
    define: { "import.meta.env.VITE_API_URL": JSON.stringify("/api"), "import.meta.env.VITE_GOOGLE_LOGIN_ENABLED": JSON.stringify("false") },
  };
  let preview, browser;
  try {
    await mkdir(report, { recursive: true });
    await vite.build(config);
    preview = await vite.preview(config);
    const origin = "http://127.0.0.1:" + preview.httpServer.address().port;
    browser = await chromium.launch({ executablePath: process.env.EVA_MFA_CHROME_PATH, headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, serviceWorkers: "block" });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const credentials = { email: "admin-ui@example.test", password };
    let ip = "203.0.113.120";
    let throttleNext = false;
    let unavailableNext = false;
    let shortChallenge = false;
    const qrPlaceholder = await QRCode.toDataURL("EVA Fashion - QR redacted for documentation", { width: 256 });
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (!url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 404, json: { success: false } });
      if (unavailableNext && url.pathname === "/api/auth/mfa/verify") {
        unavailableNext = false;
        return route.fulfill({ status: 503, json: { success: false, message: "fixture-internal-error" } });
      }
      if (throttleNext && url.pathname === "/api/auth/mfa/verify") {
        throttleNext = false;
        return route.fulfill({ status: 429, headers: { "Retry-After": "2" }, json: { success: false, code: "AUTH_RATE_LIMITED" } });
      }
      const upstream = await route.fetch({ url: apiOrigin + url.pathname + url.search,
        headers: { ...route.request().headers(), origin: "http://localhost:5176", "x-forwarded-for": ip } });
      if (shortChallenge && url.pathname === "/api/auth/login" && upstream.status() === 202) {
        return route.fulfill({ response: upstream, json: { ...await upstream.json(), expiresIn: 1 } });
      }
      return route.fulfill({ response: upstream });
    });

    const screenshot = async (filename, style) => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Page overflows horizontally: " + filename);
      await page.screenshot({ path: join(report, filename + ".png"), fullPage: true,
        animations: "disabled", style: adminCapture + (style ?? "") });
    };
    const beginLogin = async () => {
      await page.goto(origin + "/login");
      await page.locator("#login-email").fill(credentials.email);
      await page.locator("#login-password").fill(credentials.password);
      await page.locator("form.auth-form button[type=submit]").click();
    };
    const submit = async (value, label) => {
      await page.locator(".mfa-form input").fill(value);
      await page.getByRole("button", { name: label, exact: true }).click();
    };
    const getSetup = async filename => {
      const image = page.getByAltText("Mã QR thiết lập ứng dụng xác thực");
      await image.waitFor();
      const original = await image.getAttribute("src");
      await page.getByText("Nhập khóa thiết lập thủ công", { exact: true }).click();
      const secret = await page.locator(".mfa-manual code").textContent();
      await image.evaluate((element, src) => { element.setAttribute("src", src); }, qrPlaceholder);
      await image.evaluate(element => (element instanceof HTMLImageElement ? element.decode() : undefined));
      await screenshot(filename, keyMask);
      await image.evaluate((element, src) => { if (src) element.setAttribute("src", src); }, original);
      return secret;
    };
    const codes = async filename => {
      await page.waitForURL("**/mfa/recovery-codes");
      await page.locator(".mfa-code-list code").first().waitFor();
      const values = await page.locator(".mfa-code-list code").allTextContents();
      assert.equal(values.length, 8);
      await screenshot(filename, codeMask);
      return values;
    };
    const assertNoStorage = async () => {
      assert.equal(await page.evaluate(() => localStorage.getItem("eva_token")), null);
      assert.equal(await page.evaluate(() => Object.keys(sessionStorage).some(key => /otp|mfa|recovery/i.test(key))), false);
    };

    const grant = await fixtureGrant("bootstrap", id);
    await beginLogin();
    await page.getByRole("heading", { name: "Thiết lập xác thực Admin" }).waitFor();
    await screenshot("01-bootstrap-desktop");
    await submit(grant, "Tiếp tục thiết lập");
    const originalSecret = await getSetup("02-qr-va-khoa-thu-cong-desktop");
    await submit(await fixtureOtp(admin, originalSecret, -1), "Xác nhận thiết bị");
    const firstCodes = await codes("03-ma-khoi-phuc-desktop");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Tải mã khôi phục" }).click();
    const download = await downloadPromise;
    const downloaded = await readFile(await download.path(), "utf8");
    assert.ok(firstCodes.every(code => downloaded.includes(code)));
    await download.delete();
    await assertNoStorage();
    await page.getByRole("button", { name: "Tiếp tục đăng nhập" }).click();

    ip = "203.0.113.121";
    await page.setViewportSize({ width: 768, height: 1024 });
    await beginLogin();
    await page.getByRole("heading", { name: "Xác thực hai bước" }).waitFor();
    await screenshot("04-otp-tablet");
    const validCodes = await Promise.all([-1, 0, 1].map(offset => fixtureOtp(admin, originalSecret, offset)));
    const wrong = Array.from({ length: 10 }, (_, i) => String(i).padStart(6, "0")).find(value => !validCodes.includes(value));
    await submit(wrong, "Xác thực và đăng nhập");
    await page.getByRole("alert").filter({ hasText: "không chính xác" }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await screenshot("05-otp-sai-mobile");
    unavailableNext = true;
    await submit(wrong, "Xác thực và đăng nhập");
    await page.getByRole("alert").filter({ hasText: "liên hệ vận hành" }).waitFor();
    await screenshot("15-loi-he-thong-mobile");
    assert.equal(await page.getByText("fixture-internal-error").count(), 0);
    throttleNext = true;
    await submit(wrong, "Xác thực và đăng nhập");
    await page.getByRole("alert").filter({ hasText: "2 giây" }).waitFor();
    await screenshot("06-gioi-han-mobile");
    await submit(await fixtureOtp(admin, originalSecret), "Xác thực và đăng nhập");
    await page.waitForURL("**/admin");
    await assertNoStorage();
    await page.goto(origin + "/admin/security", { waitUntil: "domcontentloaded" }).catch(() => {});
    // Full reload must discard the Admin bearer. Use a fresh, still valid TOTP from the next step.
    await page.waitForURL("**/login");
    ip = "203.0.113.122";
    await beginLogin();
    const [[{ step }]] = await admin.query("SELECT FLOOR(UNIX_TIMESTAMP(NOW(6))/30) AS step");
    await submit(await fixtureOtp(admin, originalSecret, 1), "Xác thực và đăng nhập");
    await page.waitForURL("**/admin");
    await page.getByRole("link", { name: "Bảo mật", exact: true }).click();
    await page.getByRole("heading", { name: "Bảo mật tài khoản" }).waitFor();
    await screenshot("07-bao-mat-admin-mobile");
    await page.getByRole("button", { name: "Đổi thiết bị xác thực" }).click();
    await submit("fixture-wrong-password", "Tiếp tục");
    await page.getByRole("alert").filter({ hasText: "không chính xác" }).waitFor();
    await submit(password, "Tiếp tục");
    await page.getByLabel("Mã xác thực 6 chữ số").waitFor();
    await screenshot("08-doi-thiet-bi-mobile");
    // The previous login used the future step. Wait for another eligible code.
    await admin.query("SELECT SLEEP(GREATEST(0, (?+1)*30-UNIX_TIMESTAMP(NOW(6))))", [Number(step)]);
    await submit(await fixtureOtp(admin, originalSecret, 1), "Xác nhận ứng dụng hiện tại");
    const rotatedSecret = await getSetup("09-qr-thiet-bi-moi-mobile");
    await submit(await fixtureOtp(admin, rotatedSecret, -1), "Xác nhận thiết bị");
    const nextCodes = await codes("10-ma-khoi-phuc-thiet-bi-moi-mobile");
    await page.getByRole("button", { name: "Tiếp tục đăng nhập" }).click();

    ip = "203.0.113.123";
    await page.setViewportSize({ width: 320, height: 760 });
    await beginLogin();
    await page.getByRole("button", { name: "Dùng mã khôi phục" }).click();
    await screenshot("11-khoi-phuc-mobile-320");
    await submit(nextCodes[0], "Tiếp tục thiết lập");
    const recoverySecret = await getSetup("12-qr-khoi-phuc-mobile-320");
    await submit(await fixtureOtp(admin, recoverySecret, -1), "Xác nhận thiết bị");
    await codes("13-ma-khoi-phuc-mobile-320");
    await page.getByRole("button", { name: "Tiếp tục đăng nhập" }).click();
    ip = "203.0.113.121";
    shortChallenge = true;
    await beginLogin();
    await page.getByRole("alert").filter({ hasText: "đã hết hạn" }).waitFor();
    assert.equal(await page.locator(".eva-chatbot").isVisible(), false);
    await screenshot("14-challenge-het-han-mobile");
    await assertNoStorage();
    await context.close();
  } finally {
    await browser?.close();
    if (preview) {
      preview.httpServer.closeAllConnections();
      await new Promise(resolveClose => preview.httpServer.close(resolveClose));
    }
    const target = await realpath(buildRoot);
    assert.equal(dirname(target), tmp);
    assert.ok(basename(target).startsWith("eva-mfa-ui-"));
    await rm(target, { recursive: true, force: true, maxRetries: 4 });
  }
}

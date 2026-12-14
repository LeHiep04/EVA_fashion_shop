import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const cookieName = "eva_browser_fixture_account";
const challenge = "fixture-only-admin-challenge";
const password = "Fixture password 2026!";
const otp = "123456";

export function fixtureIdentity(token, role, id, name = "EVA Fixture") {
  return {
    success: true, token, expiresIn: role === "ADMIN" ? 1800 : 900,
    sessionId: randomUUID().replaceAll("-", ""),
    user: { ma_tk: id, vai_tro: role, ho_ten: name, email: "fixture@example.invalid" },
  };
}

export async function selectFixtureCustomer(context, origin, token) {
  assert.equal(new URL(origin).hostname, "127.0.0.1");
  await context.addCookies([{ name: cookieName, value: token, url: origin, httpOnly: true, sameSite: "Strict" }]);
}

// All authentication here is intercepted by Playwright; nothing goes to a real API.
// Admin never receives a refresh credential. Each new document needs a new MFA login.
export async function mockFixtureAuth(route, identities) {
  const req = route.request();
  const path = new URL(req.url()).pathname;
  if (!path.startsWith("/api/auth/")) return false;
  const headers = req.headers();
  const reply = (status, json) => route.fulfill({ status, json });
  const reject = (status = 401) => reply(status, { success: false, code: "AUTH_INVALID" });
  const admin = identities.find(x => x.user.vai_tro === "ADMIN");
  const cookie = (headers.cookie || "").split(";").map(x => x.trim())
    .find(x => x.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
  const customer = identities.find(x => x.user.vai_tro === "CUSTOMER" && x.token === cookie);
  if (path === "/api/auth/me") {
    const identity = identities.find(x => headers.authorization === "Bearer " + x.token);
    if (identity) await reply(200, { success: true, user: identity.user });
    else await reject();
    return true;
  }
  if (req.method() !== "POST" || headers["x-eva-session"] !== "1") {
    await reject(403); return true;
  }
  if (path === "/api/auth/session/refresh") {
    if (customer && /^[A-Za-z0-9_-]{43}$/.test(headers["x-eva-refresh-nonce"] || "")) await reply(200, customer);
    else await reject();
  } else if (path === "/api/auth/login") {
    const body = req.postDataJSON();
    if (admin && body?.email === admin.user.email && body?.mat_khau === password)
      await reply(202, { success: true, mfaRequired: true, challenge, expiresIn: 180, flow: "verify", canRecover: false });
    else await reject();
  } else if (path === "/api/auth/mfa/verify") {
    const body = req.postDataJSON();
    if (admin && body?.challenge === challenge && body?.code === otp) await reply(200, admin);
    else await reject();
  } else await reject(404);
  return true;
}

export async function loginFixtureAdmin(page, origin, target) {
  if (new URL(page.url()).pathname !== "/login") await page.goto(origin + "/login");
  await page.locator("#login-email").fill("fixture@example.invalid");
  await page.locator("#login-password").fill(password);
  await page.locator("form.auth-form button[type=submit]").click();
  await page.locator(".mfa-form input").fill(otp);
  await page.getByRole("button", { name: "Xác thực và đăng nhập", exact: true }).click();
  await page.waitForURL("**/admin");
  // SPA navigation preserves the in-memory Admin credential. No full reload here.
  await page.evaluate(path => {
    const state = history.state;
    history.pushState({ usr: null, key: crypto.randomUUID(), idx: (state?.idx ?? 0) + 1 }, "", path);
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  }, target);
  await page.waitForURL(origin + target);
  assert.equal(await page.evaluate(() => localStorage.getItem("eva_token")), null);
}

export async function reloadFixtureAdmin(page, origin, target) {
  await page.reload();
  await page.waitForURL("**/login");
  await loginFixtureAdmin(page, origin, target);
}

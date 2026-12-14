import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, resolve } from "node:path";

const root = fileURLToPath(new URL("../../../client",import.meta.url));
const email = label => label + "@example.test";

export async function verifyCustomerBrowser({ frontendPort, apiOrigin, admin, password, playwright, chrome }) {
  const { chromium } = await import(pathToFileURL(resolve(playwright)).href);
  const vite = await import(pathToFileURL(join(root,"node_modules/vite/dist/node/index.js")).href);
  const frontend = await vite.createServer({
    root, envDir:false, logLevel:"error", server:{host:"127.0.0.1",port:frontendPort,strictPort:true,ws:false},
    define: { "import.meta.env.VITE_API_URL":JSON.stringify(apiOrigin+"/api"), "import.meta.env.VITE_GOOGLE_LOGIN_ENABLED":JSON.stringify("false") },
  });
  let browser;
  try {
    await frontend.listen();
    const base = "http://127.0.0.1:"+frontendPort;
    browser = await chromium.launch({ executablePath:chrome, headless:true, args:["--disable-background-networking","--no-first-run"] });
    const context = await browser.newContext({serviceWorkers:"block"});
    let denyToken, forcedOrderRequests = 0, refreshCalls = 0, grabResponse;
    let releaseLate;
    const late = new Promise(resolve => { releaseLate=resolve; });
    await context.route("**/*", async route => {
      const sent=route.request(), url=new URL(sent.url());
      if (url.origin===base) return route.continue();
      if (url.origin!==apiOrigin) return route.abort();
      if (url.pathname==="/api/auth/session/refresh" && sent.method()==="POST") refreshCalls++;
      if (sent.method()==="OPTIONS") return route.continue();
      const headers={"access-control-allow-origin":base,"access-control-allow-credentials":"true"};
      if (url.pathname==="/api/checkout" && sent.method()==="POST") {
        forcedOrderRequests++;
        return route.fulfill({status:401,headers,json:{success:false}});
      }
      if (url.pathname==="/api/auth/me" && url.searchParams.has("late")) {
        grabResponse?.();
        await late;
        return route.fulfill({status:200,headers,json:{user:{email:"late-customer@example.test"}}}).catch(()=>{});
      }
      if (url.pathname==="/api/auth/me" && denyToken && sent.headers().authorization===denyToken) {
        return route.fulfill({status:401,headers,json:{success:false}});
      }
      if (url.pathname.startsWith("/api/auth/")) return route.continue();
      return route.fulfill({status:404,headers,json:{success:false}});
    });
    const tab = await context.newPage();
    tab.setDefaultTimeout(10000);
    const [[{id}]] = await admin.execute("SELECT CAST(ma_tk AS CHAR) id FROM tai_khoan WHERE email=?",[email("browser-a")]);
    const pendingKey="eva_checkout_intent:"+id;
    const marker=randomUUID();
    await tab.addInitScript(({ pendingKey, marker }) => {
      if (sessionStorage.getItem("fixture_boot")) return;
      sessionStorage.setItem("fixture_boot","1");
      localStorage.setItem("eva_token","fixture-legacy-local");
      sessionStorage.setItem("eva_token","fixture-legacy-tab");
      localStorage.setItem(pendingKey,marker);
      localStorage.setItem("eva_cart",JSON.stringify([{product:{ma_sp:1,ten_sp:"fixture",gia:10000},variant:{ma_bien_the:1,so_luong_ton:4},quantity:2}]));
    },{pendingKey,marker});
    const login=async (page,label) => {
      await page.goto(base+"/login");
      await page.locator("#login-email").fill(email(label));
      await page.locator("#login-password").fill(password);
      await page.locator("form.auth-form button[type=submit]").click();
      await page.waitForURL(base+"/");
      await page.goto(base+"/profile");
      await page.locator('input[type="email"]').filter({visible:true}).waitFor();
      assert.equal(await page.locator('input[type="email"]').inputValue(),email(label));
    };
    await login(tab,"browser-a");
    const cookies=await context.cookies(apiOrigin+"/api/auth/session/refresh");
    const cookie=cookies.find(c=>c.name==="eva_refresh_local");
    assert.ok(cookie?.httpOnly && cookie.sameSite==="Strict");
    assert.equal(cookie.path,"/api/auth");
    assert.equal(await tab.evaluate(()=>document.cookie.includes("eva_refresh_local")),false);
    assert.equal(await tab.evaluate(()=>localStorage.getItem("eva_token") || sessionStorage.getItem("eva_token")),null);
    await tab.reload();
    await tab.locator('input[type="email"]').waitFor();
    assert.equal(await tab.locator('input[type="email"]').inputValue(),email("browser-a"));

    await tab.goto(base+"/admin");
    await tab.waitForURL(base+"/");
    await tab.goto(base+"/checkout");
    await tab.getByRole("button",{name:"Kiểm tra lượt đặt"}).waitFor();
    const sibling=await context.newPage();
    sibling.setDefaultTimeout(10000);
    await sibling.goto(base+"/profile");
    await sibling.locator('input[type="email"]').waitFor();
    const seen=tab.waitForRequest(req=>req.url()===apiOrigin+"/api/auth/me");
    await tab.evaluate(async ({path})=>{const {default:api}=await import(path); await api.get("/auth/me");},{path:"/src/services/api.ts"});
    denyToken=(await seen).headers().authorization;
    const initialCount=refreshCalls;
    const roles=await tab.evaluate(async ({path})=>{
      const {default:api}=await import(path);
      return Promise.all(Array.from({length:7},async()=> (await api.get("/auth/me")).data.user.vai_tro));
    },{path:"/src/services/api.ts"});
    denyToken=null;
    assert.deepEqual(new Set(roles),new Set(["CUSTOMER"]));
    assert.equal(refreshCalls,initialCount+1);

    await tab.evaluate(async ({path})=>{
      const {default:api}=await import(path);
      await api.post("/checkout",{fixture:true}).catch(()=>{});
    },{path:"/src/services/api.ts"});
    assert.equal(forcedOrderRequests,1);
    const waiting=new Promise(resolve=>{grabResponse=resolve;});
    await sibling.evaluate(({path})=>{
      window.fixtureLate=import(path).then(({default:api})=>api.get("/auth/me?late=1")).then(
        ()=>"completed",error=>error.code??"failed");
    },{path:"/src/services/api.ts"});
    await waiting;
    await tab.getByRole("button",{name:"Tùy chọn tài khoản"}).click();
    await tab.getByRole("button",{name:"Đăng xuất",exact:true}).click();
    await sibling.waitForURL("**/login");
    releaseLate();
    assert.equal(await sibling.evaluate(()=>window.fixtureLate),"ERR_CANCELED");
    await login(sibling,"browser-b");
    await sibling.goto(base+"/checkout");
    assert.equal(await sibling.getByRole("button",{name:"Kiểm tra lượt đặt"}).count(),0);
    assert.deepEqual(await sibling.evaluate(key=>[localStorage.getItem(key),JSON.parse(localStorage.getItem("eva_cart"))[0].quantity],pendingKey),[marker,2]);

    await admin.execute(`UPDATE auth_sessions s JOIN tai_khoan t ON t.ma_tk=s.ma_tk
      SET s.revoked_at=UTC_TIMESTAMP(6) WHERE t.email=?`,[email("browser-b")]);
    const beforeFailure=refreshCalls;
    await sibling.goto(base+"/profile");
    await sibling.waitForURL("**/login");
    assert.equal(refreshCalls,beforeFailure+1);
    await context.close();
  } finally {
    await browser?.close();
    await frontend.close();
  }
}

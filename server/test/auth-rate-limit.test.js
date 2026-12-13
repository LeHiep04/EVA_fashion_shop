import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { readAuthRateConfig } from "../src/config/auth-rate-limit.js";
import { createAuthRateLimiter, createMemoryAuthStore, readAuthEmailIdentity } from "../src/middlewares/auth-rate-limit.js";

test("auth configuration rejects unsafe proxy values and invalid limits", () => {
  for (const value of ["true", "1", "0.0.0.0/0", "::/0", "::ffff:0:0/96", "127.0.0.1/33", "::1/129", "127.0.0.1,"]) {
    assert.throws(() => readAuthRateConfig({ AUTH_TRUSTED_PROXIES: value }), /AUTH_TRUSTED_PROXIES/);
  }
  for (const value of ["0", "-1", "NaN", "1e3", "999999", ""]) {
    assert.throws(() => readAuthRateConfig({ AUTH_RATE_LOGIN_PAIR_LIMIT: value }), /AUTH_RATE_LOGIN_PAIR_LIMIT/);
  }
  assert.deepEqual(readAuthRateConfig({ AUTH_TRUSTED_PROXIES: "127.0.0.1/32, ::1" }).trustedProxies, ["127.0.0.1/32", "::1"]);
  assert.deepEqual(readAuthRateConfig({}).trustedProxies, []);
});

test("bounded counter capacity preserves quota and expiry restores capacity", t => {
  let clock = 0;
  const store = createMemoryAuthStore(64, () => clock);
  t.after(() => store.close());
  const buckets = Array.from({ length: 64 }, (_, index) => ({ key: String(index), limit: 1, window: 8 }));
  assert.equal(store.consume(buckets), 0);
  assert.equal(store.consume([{ key: "extra", limit: 1, window: 2 }]), 15);
  clock = 5000;
  assert.equal(store.consume([buckets[0]]), 3);
  clock = 8000;
  assert.equal(store.consume(buckets), 0);
  store.remember("known");
  assert.equal(store.isKnown("known"), true);
  for (let i = 0; i < 2048; i++) store.remember("known-" + i);
  assert.equal(store.isKnown("known"), false);
  clock += 3600000;
  assert.equal(store.isKnown("known-2047"), false);
});

test("the periodic sweep reclaims expired counters without revisiting their keys", t => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 0 });
  const store = createMemoryAuthStore(64);
  t.after(() => store.close());
  assert.equal(store.consume(Array.from({ length: 64 }, (_, i) => ({ key: "expired-" + i, limit: 1, window: 1 }))), 0);
  const newBucket = { key: "new", limit: 1, window: 1 };
  assert.equal(store.consume([newBucket]), 15);
  t.mock.timers.tick(15000);
  assert.equal(store.consume([newBucket]), 0);
});

async function harness(t, options, handler) {
  const config = readAuthRateConfig(options);
  let now = 0;
  const store = createMemoryAuthStore(config.maxKeys, () => now);
  const limiter = createAuthRateLimiter(config, { store });
  const app = express();
  app.set("trust proxy", config.trustedProxies.length ? config.trustedProxies : false);
  app.post("/", limiter.edge("login"), express.json(),
    limiter.handle("login", handler ?? ((_req, res) => res.sendStatus(401)), readAuthEmailIdentity));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); server.closeAllConnections(); store.close(); });

  return {
    advance(ms) { now += ms; },
    request(email, forwarded) {
      return fetch("http://127.0.0.1:" + server.address().port, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": forwarded },
        body: JSON.stringify({ email }),
      });
    },
  };
}

test("untrusted forwarded header cannot switch IP and quota recovers", async t => {
  const { request, advance } = await harness(t, { AUTH_RATE_LOGIN_IP_LIMIT: "2", AUTH_RATE_LOGIN_WINDOW_SECONDS: "10" });
  assert.equal((await request("fixture1@example.test", "192.0.2.1")).status, 401);
  assert.equal((await request("fixture2@example.test", "192.0.2.2")).status, 401);
  const limited = await request("fixture3@example.test", "192.0.2.3");
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "10");
  assert.equal((await limited.json()).code, "AUTH_RATE_LIMITED");
  advance(10000);
  assert.equal((await request("fixture3@example.test", "192.0.2.3")).status, 401);
});

test("trusted proxy uses the closest untrusted address and groups IPv6 sources", async t => {
  const { request } = await harness(t, { AUTH_TRUSTED_PROXIES: "127.0.0.1/32", AUTH_RATE_LOGIN_IP_LIMIT: "1" });
  assert.equal((await request("fixture@example.test", "192.0.2.10, 198.51.100.4")).status, 401);
  assert.equal((await request("fixture@example.test", "192.0.2.20, 198.51.100.4")).status, 429);
  assert.equal((await request("fixture@example.test", "::ffff:198.51.100.4")).status, 429);
  assert.equal((await request("fixture@example.test", "2001:db8::10")).status, 401);
  assert.equal((await request("fixture@example.test", "2001:0db8:0:0:1::20")).status, 429);
  assert.equal((await request("fixture@example.test", "2001:db8:0:1::10")).status, 401);
});

test("global and concurrent work ceilings apply independently", async t => {
  let entered, release;
  const inside = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const { request, advance } = await harness(t, {
    AUTH_TRUSTED_PROXIES: "127.0.0.1/32", AUTH_RATE_GLOBAL_LIMIT: "2", AUTH_RATE_MAX_IN_FLIGHT: "1",
  }, async (_req, res) => { entered(); await gate; res.sendStatus(401); });
  const first = request("fixture1@example.test", "192.0.2.1");
  await inside;
  try {
    const concurrent = await request("fixture2@example.test", "192.0.2.2");
    assert.equal(concurrent.status, 429);
    assert.equal(concurrent.headers.get("Retry-After"), "1");
  } finally { release(); }
  assert.equal((await first).status, 401);
  const global = await request("fixture3@example.test", "192.0.2.3");
  assert.equal(global.status, 429);
  assert.equal(global.headers.get("Retry-After"), "60");
  advance(60000);
  assert.equal((await request("fixture3@example.test", "192.0.2.3")).status, 401);
});

test("limiter stores opaque keys and emits no raw authentication input", async t => {
  const keys = [];
  const logs = ["log", "warn", "error"].map(name => t.mock.method(console, name, () => {}));
  const store = {
    consume(buckets) {
      keys.push(...buckets.map(bucket => bucket.key));
      return 0;
    },
    isKnown() { return false; },
    remember(key) { keys.push(key); },
  };
  const limiter = createAuthRateLimiter(readAuthRateConfig({}), { store });
  const input = { email: "fixture-private@example.test", mat_khau: "fixture-private-password" };
  const req = { ip: "192.0.2.1", body: input, headers: { authorization: "Bearer fixture-private-token" } };
  const res = { locals: {}, statusCode: 200, writableEnded: false };
  const next = error => { if (error) throw error; };
  await limiter.edge("login")(req, res, next);
  await limiter.handle("login", (_req, reply) => { reply.writableEnded = true; }, readAuthEmailIdentity)(req, res, next);
  assert.equal(new Set(keys).size, 5);
  assert.ok(keys.every(key => /^[a-f0-9]{64}$/.test(key)));
  assert.ok(logs.every(log => log.mock.callCount() === 0));
});

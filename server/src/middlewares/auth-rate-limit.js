import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { normalizeAuthEmail } from "../utils/auth-input.js";

const cleanupSeconds = 15;
const knownSourceTtl = 60 * 60 * 1000;
const maxKnownSources = 2048;

function sourceNetwork(value) {
  const address = value?.split("%", 1)[0] ?? "";
  const family = isIP(address);
  if (family === 4) return address;
  if (family !== 6) return "unresolved";
  const canonical = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  const [left, right] = canonical.split("::");
  const head = left ? left.split(":") : [];
  const tail = right ? right.split(":") : [];
  const parts = right === undefined ? head : [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail];
  if (parts.slice(0, 5).every(part => part === "0") && parts[5] === "ffff") {
    const upper = parseInt(parts[6], 16), lower = parseInt(parts[7], 16);
    return [upper >> 8, upper & 255, lower >> 8, lower & 255].join(".");
  }
  return parts.slice(0, 4).join(":") + "::/64";
}

export function createMemoryAuthStore(maxKeys, now = Date.now) {
  const counters = new Map();
  const knownSources = new Map();

  function sweep() {
    const time = now();
    for (const [key, entry] of counters) if (entry.expires <= time) counters.delete(key);
    for (const [key, expires] of knownSources) if (expires <= time) knownSources.delete(key);
  }

  const timer = setInterval(sweep, cleanupSeconds * 1000);
  timer.unref();

  return {
    // All applicable buckets are charged atomically within this store.
    consume(buckets) {
      const time = now();
      let retryAfter = 0, newKeys = 0;
      for (const { key, limit } of buckets) {
        const entry = counters.get(key);
        if (!entry || entry.expires <= time) {
          counters.delete(key);
          newKeys++;
        } else if (entry.count >= limit) {
          retryAfter = Math.max(retryAfter, Math.ceil((entry.expires - time) / 1000));
        }
      }
      if (retryAfter) return retryAfter;
      if (counters.size + newKeys > maxKeys) return cleanupSeconds;
      for (const { key, window } of buckets) {
        const entry = counters.get(key);
        if (entry) entry.count++;
        else counters.set(key, { count: 1, expires: time + window * 1000 });
      }
      return 0;
    },
    isKnown(key) { return (knownSources.get(key) ?? 0) > now(); },
    remember(key) {
      knownSources.delete(key);
      if (knownSources.size >= maxKnownSources) knownSources.delete(knownSources.keys().next().value);
      knownSources.set(key, now() + knownSourceTtl);
    },
    close() { clearInterval(timer); },
  };
}

export function authRateLimited(res, retryAfter) {
  return res.set("Retry-After", String(retryAfter))
    .append("Access-Control-Expose-Headers", "Retry-After")
    .status(429)
    .json({ success: false, code: "AUTH_RATE_LIMITED", message: "Có quá nhiều yêu cầu. Vui lòng thử lại sau." });
}

export function readAuthEmailIdentity(req) {
  const email = normalizeAuthEmail(req.body?.email);
  if (!email || email.length > 150) return null;
  // Approximate case/accent-insensitive email collation for limits only.
  return email.normalize("NFKD").replace(/\p{M}/gu, "");
}

export function createAuthRateLimiter(config, { store = createMemoryAuthStore(config.maxKeys), secret = randomBytes(32) } = {}) {
  let active = 0;
  const key = (...parts) => createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex");

  async function limitIdentity(action, source, identity) {
    if (!identity) return 0;
    const policy = config.actions[action];
    const buckets = [{ key: key(action, "pair", source, identity), limit: policy.pair, window: policy.window }];
    if (action !== "login" || !await store.isKnown(key("known", source, identity))) {
      buckets.push({ key: key(action, "account", identity), limit: policy.account, window: policy.accountWindow });
    }
    return store.consume(buckets);
  }

  return {
    async remember(res, email) {
      const identity = readAuthEmailIdentity({ body: { email } });
      if (identity && res.locals.authSource) await store.remember(key("known", res.locals.authSource, identity));
    },
    edge(action) {
      return async (req, res, next) => {
        try {
          const source = sourceNetwork(req.ip);
          const policy = config.actions[action];
          const retry = await store.consume([
            { key: key("global"), limit: config.global, window: config.globalWindow },
            { key: key(action, "ip", source), limit: policy.ip, window: policy.window },
          ]);
          if (retry) return authRateLimited(res, retry);
          res.locals.authSource = source;
          next();
        } catch (error) { next(error); }
      };
    },
    handle(action, handler, identityOf = () => null) {
      return async (req, res, next) => {
        if (active >= config.concurrency) return authRateLimited(res, 1);
        active++;
        try {
          const source = res.locals.authSource;
          const identity = identityOf(req);
          const retry = await limitIdentity(action, source, identity);
          if (retry) return authRateLimited(res, retry);
          await handler(req, res, verified => limitIdentity(action, source, verified));
          if (action === "login" && identity && res.statusCode === 200 && res.writableEnded) {
            await store.remember(key("known", source, identity));
          }
        } catch (error) { next(error); }
        finally { active--; }
      };
    },
  };
}

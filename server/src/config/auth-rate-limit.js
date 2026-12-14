import { isIP } from "node:net";

const defaults = {
  login: { ip: 20, pair: 5, account: 12, window: 300, accountWindow: 60 },
  register: { ip: 6, pair: 3, account: 12, window: 600, accountWindow: 60 },
  google: { ip: 30, pair: 8, account: 16, window: 60, accountWindow: 60 },
  password: { ip: 20, pair: 5, account: 10, window: 600, accountWindow: 600 },
  mfa_verify: { ip: 30, pair: 5, account: 10, window: 60, accountWindow: 600 },
  mfa_setup: { ip: 12, pair: 5, account: 10, window: 60, accountWindow: 600 },
  refresh: { ip: 90, pair: 20, account: 30, window: 60, accountWindow: 60 },
};

function integer(env, name, fallback, minimum, maximum) {
  const raw = env[name] ?? String(fallback);
  const value = Number(raw);
  if (!/^\d{1,6}$/.test(raw) || value < minimum || value > maximum) {
    throw new Error(`Invalid auth rate limit setting: ${name}`);
  }
  return value;
}

export function readAuthRateConfig(env = process.env) {
  const trusted = env.AUTH_TRUSTED_PROXIES?.trim();
  const trustedProxies = trusted ? trusted.split(",").map(value => value.trim()) : [];
  if (trustedProxies.length > 32 || trustedProxies.some(value => {
    const [address, prefix, ...extra] = value.split("/");
    const family = isIP(address);
    if (!family || address.includes("%") || extra.length > 0) return true;
    // Configure IPv4 peers by their IPv4 address to avoid mapped IPv6 ranges.
    if (family === 6 && /^\[::ffff:[0-9a-f]+:[0-9a-f]+\]$/.test(new URL(`http://[${address}]/`).hostname)) return true;
    return prefix !== undefined && (!/^[1-9]\d{0,2}$/.test(prefix) || Number(prefix) > (family === 4 ? 32 : 128));
  })) {
    throw new Error("Invalid auth rate limit setting: AUTH_TRUSTED_PROXIES");
  }

  const actions = Object.fromEntries(Object.entries(defaults).map(([name, policy]) => {
    const prefix = "AUTH_RATE_" + name.toUpperCase() + "_";
    return [name, {
      ip: integer(env, prefix + "IP_LIMIT", policy.ip, 1, 5000),
      pair: integer(env, prefix + "PAIR_LIMIT", policy.pair, 1, 5000),
      account: integer(env, prefix + "ACCOUNT_LIMIT", policy.account, 1, 5000),
      window: integer(env, prefix + "WINDOW_SECONDS", policy.window, 1, 3600),
      accountWindow: integer(env, prefix + "ACCOUNT_WINDOW_SECONDS", policy.accountWindow, 1, 3600),
    }];
  }));

  return {
    trustedProxies, actions,
    global: integer(env, "AUTH_RATE_GLOBAL_LIMIT", 240, 1, 10_000),
    globalWindow: integer(env, "AUTH_RATE_GLOBAL_WINDOW_SECONDS", 60, 1, 3600),
    concurrency: integer(env, "AUTH_RATE_MAX_IN_FLIGHT", 8, 1, 64),
    maxKeys: integer(env, "AUTH_RATE_MAX_KEYS", 16384, 64, 100_000),
  };
}

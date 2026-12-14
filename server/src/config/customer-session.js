const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
const devOrigins = [5173, 5174, 5176].flatMap(port => ["localhost", "127.0.0.1"].map(host => `http://${host}:${port}`));
export const customerIssuer = "eva-customer";
export const customerAudience = "eva-customer-api";

export function readSessionSecret(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value)) return null;
  const key = Buffer.from(value, "base64url");
  return key.length === 32 && key.toString("base64url") === value ? key : null;
}

export function readCustomerSessionConfig(env = process.env) {
  const production = env.NODE_ENV === "production";
  const key = readSessionSecret(env.CUSTOMER_SESSION_KEY);
  const number = (name, initial, min, max) => {
    const value = env[name] ?? String(initial);
    if (!/^\d{1,7}$/.test(value) || Number(value) < min || Number(value) > max) throw new Error("Invalid " + name);
    return Number(value);
  };
  const accessSeconds = number("CUSTOMER_ACCESS_SECONDS", 900, 60, 1800);
  const sessionSeconds = number("CUSTOMER_SESSION_SECONDS", 604800, 3600, 2592000);
  const retrySeconds = number("CUSTOMER_REFRESH_RETRY_SECONDS", 30, 10, 60);
  const origins = new Set((env.CUSTOMER_SESSION_ORIGINS ?? (production ? "" : devOrigins.join(","))).split(",").map(s => s.trim()).filter(Boolean));
  const site = env.CUSTOMER_SESSION_SITE;
  const api = env.CUSTOMER_SESSION_API_ORIGIN;
  const proxy = env.CUSTOMER_SESSION_PROXY_ORIGIN;
  const parseOrigin = text => {
    const url = new URL(text);
    if (url.origin !== text) throw new Error("Invalid session origin");
    return url;
  };
  const belongs = url => url.protocol === "https:" && (url.hostname === site || url.hostname.endsWith("." + site));
  const apiUrl = api ? parseOrigin(api) : null;
  const proxyUrl = proxy ? parseOrigin(proxy) : null;

  if (proxyUrl) {
    if (
      !production ||
      !apiUrl ||
      !site ||
      proxyUrl.protocol !== "https:" ||
      proxyUrl.origin !== "https://eva-fashion-api.onrender.com" ||
      apiUrl.origin !== "https://eva-fashion-shop.vercel.app" ||
      site !== apiUrl.hostname ||
      origins.size !== 1 ||
      !origins.has(apiUrl.origin)
    ) {
      throw new Error("Invalid customer session reverse proxy");
    }
  }
  if (production && (site || api || origins.size) &&
      (!site || !/^[a-z\d-]+(?:\.[a-z\d-]+)+$/.test(site) || !apiUrl || !belongs(apiUrl) || !origins.size)) {
    throw new Error("Invalid production customer session site");
  }
  for (const text of origins) {
    const url = parseOrigin(text);
    if (production ? !belongs(url) : !loopback.has(url.hostname) || !["http:", "https:"].includes(url.protocol)) {
      throw new Error("Invalid customer session frontend origin");
    }
  }
  if (env.CUSTOMER_SESSION_KEY && (!key || env.CUSTOMER_SESSION_KEY === env.JWT_SECRET)) throw new Error("Invalid CUSTOMER_SESSION_KEY");
  return {
    key,
    production,
    origins,
    apiHost: apiUrl?.host,
    proxyHost: proxyUrl?.host ?? null,
    accessSeconds,
    sessionSeconds,
    retrySeconds,
    enabled: Boolean(
      key &&
      env.JWT_SECRET &&
      (
        !production ||
        (
          apiUrl &&
          origins.size &&
          Buffer.byteLength(env.JWT_SECRET) >= 32
        )
      )
    ),
  };
}

export const customerSessionConfig = readCustomerSessionConfig();

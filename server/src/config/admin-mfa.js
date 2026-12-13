const namePattern = /^[a-zA-Z0-9_-]{1,32}$/;

function invalid(name) {
  throw new Error("Invalid Admin MFA setting: " + name);
}

function decodeKey(value, name) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value)) invalid(name);
  const key = Buffer.from(value, "base64url");
  if (key.length !== 32 || key.toString("base64url") !== value) invalid(name);
  return key;
}

export function readAdminMfaConfig(env = process.env) {
  const mode = env.ADMIN_MFA_MODE ?? "blocked";
  if (mode === "blocked") return { enabled: false };
  if (mode !== "enforced") invalid("ADMIN_MFA_MODE");
  const environment = env.ADMIN_MFA_ENV_ID;
  const activeKeyId = env.ADMIN_MFA_ACTIVE_KEY_ID;
  if (!namePattern.test(environment ?? "")) invalid("ADMIN_MFA_ENV_ID");
  if (!namePattern.test(activeKeyId ?? "")) invalid("ADMIN_MFA_ACTIVE_KEY_ID");
  let rawKeys;
  try { rawKeys = JSON.parse(env.ADMIN_MFA_ENCRYPTION_KEYS ?? ""); }
  catch { invalid("ADMIN_MFA_ENCRYPTION_KEYS"); }
  if (!rawKeys || Array.isArray(rawKeys) || typeof rawKeys !== "object") invalid("ADMIN_MFA_ENCRYPTION_KEYS");
  const entries = Object.entries(rawKeys);
  if (entries.length < 1 || entries.length > 8) invalid("ADMIN_MFA_ENCRYPTION_KEYS");
  const keys = new Map(entries.map(([id, raw]) => {
    if (!namePattern.test(id)) invalid("ADMIN_MFA_ENCRYPTION_KEYS");
    return [id, decodeKey(raw, "ADMIN_MFA_ENCRYPTION_KEYS")];
  }));
  if (!keys.has(activeKeyId)) invalid("ADMIN_MFA_ACTIVE_KEY_ID");
  const jwtKey = decodeKey(env.ADMIN_MFA_JWT_SECRET, "ADMIN_MFA_JWT_SECRET");
  const macKey = decodeKey(env.ADMIN_MFA_MAC_KEY, "ADMIN_MFA_MAC_KEY");
  const allKeys = [...keys.values(), jwtKey, macKey];
  if (new Set(allKeys.map(key => key.toString("base64url"))).size !== allKeys.length ||
      allKeys.some(key => key.toString("base64url") === env.JWT_SECRET || key.equals(Buffer.from(env.JWT_SECRET ?? "")))) {
    invalid("Admin MFA keys must be distinct from one another and the Customer signing key");
  }
  return { enabled: true, environment, keys, activeKeyId, jwtKey, macKey, issuer: "eva-admin/" + environment };
}

export const adminMfaConfig = readAdminMfaConfig();
export const adminAccessSeconds = 1800;
export const adminAudience = "eva-admin-api";

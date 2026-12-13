import { createHmac, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import db from "../config/database.js";
import { readOrderId } from "../utils/order-id.js";
import { isExistingPassword } from "../utils/auth-input.js";
import { adminAccessSeconds, adminAudience, adminMfaConfig as mfa } from "../config/admin-mfa.js";
import { equalBuffer, openTotp, passwordBinding } from "./admin-mfa-crypto.js";

export const localPasswordPrefix = "eva:bcrypt:v1:";
export const googleOnlyPassword = "eva:google-only:v1";
export const accountIdSql = "CAST(CAST(? AS DECIMAL(20,0)) AS UNSIGNED)";

export function accountHasPassword(account) {
  return account.mat_khau !== googleOnlyPassword &&
    (account.mat_khau.startsWith(localPasswordPrefix) || !account.is_google_account || account.vai_tro === "ADMIN");
}

export function bcryptHash(stored) {
  return stored.startsWith(localPasswordPrefix) ? stored.slice(localPasswordPrefix.length) : stored;
}

export function canComparePassword(value, stored) {
  // Unprefixed hashes may have been created before the UTF-8 length limit.
  return isExistingPassword(value) && (!stored.startsWith(localPasswordPrefix) || Buffer.byteLength(value) <= 72);
}

function binding(account) {
  return createHmac("sha256", process.env.JWT_SECRET)
    .update(JSON.stringify(["eva-auth-v1", String(account.ma_tk), account.vai_tro, account.mat_khau])).digest("hex");
}

export function issueAuthToken(account) {
  if (account.vai_tro !== "CUSTOMER") throw new Error("Customer JWT requires the Customer role");
  return jwt.sign({ ma_tk: account.ma_tk, vai_tro: account.vai_tro, session: binding(account) }, process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: process.env.JWT_EXPIRES_IN || "7d" });
}

async function verifyAdminSession(token) {
  if (!mfa.enabled) return null;
  let claims;
  try {
    claims = jwt.verify(token, mfa.jwtKey, { algorithms: ["HS256"], issuer: mfa.issuer, audience: adminAudience });
  } catch { return null; }
  const id = readOrderId(claims?.ma_tk);
  if (!id || claims.vai_tro !== "ADMIN" || claims.token_use !== "admin_access" ||
      !Array.isArray(claims.amr) || claims.amr.length !== 2 || claims.amr[0] !== "pwd" || claims.amr[1] !== "otp" ||
      !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) ||
      !Number.isSafeInteger(claims.mfa_at) || Math.abs(claims.mfa_at - claims.iat) > 2 ||
      claims.iat > Math.floor(Date.now() / 1000) + 5 || claims.exp - claims.iat !== adminAccessSeconds ||
      typeof claims.mfa_version !== "string" || !/^[1-9]\d{0,19}$/.test(claims.mfa_version) ||
      typeof claims.session !== "string" || !/^[a-f0-9]{64}$/.test(claims.session)) return null;
  const [[account]] = await db.execute(`SELECT CAST(t.ma_tk AS CHAR) ma_tk,t.mat_khau,t.vai_tro,t.trang_thai,
    s.status,CAST(s.mfa_version AS CHAR) version,s.factor_id,s.secret_key_id,s.secret_iv,s.secret_ciphertext,s.secret_tag
    FROM tai_khoan t JOIN admin_mfa_state s ON t.ma_tk=s.ma_tk WHERE t.ma_tk=${accountIdSql}`, [id]);
  if (account?.vai_tro !== "ADMIN" || account.trang_thai !== "ACTIVE" || account.status !== "ACTIVE" ||
      account.version !== claims.mfa_version || !equalBuffer(Buffer.from(claims.session, "hex"), passwordBinding(account, "access"))) return null;
  openTotp(id, account.factor_id, account.secret_key_id, account.secret_iv, account.secret_ciphertext, account.secret_tag);
  return { ma_tk: id, vai_tro: "ADMIN", mfaVerified: true, mfaVersion: account.version };
}

export async function verifyAuthSession(token) {
  if (typeof token !== "string" || token.length > 4096) return null;
  // The untrusted type is only a dispatch hint. Each verifier checks its own signed profile.
  let profile;
  try { profile = jwt.decode(token)?.token_use; } catch { return null; }
  if (profile === "admin_access") return verifyAdminSession(token);
  let claims;
  try { claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] }); }
  catch { return null; }
  const id = readOrderId(claims?.ma_tk);
  if (!id || claims.vai_tro !== "CUSTOMER") return null;
  const [[account]] = await db.execute(`SELECT CAST(ma_tk AS CHAR) ma_tk, mat_khau, vai_tro, trang_thai
    FROM tai_khoan WHERE ma_tk=${accountIdSql}`, [id]);
  if (!account || account.vai_tro !== claims.vai_tro || account.trang_thai !== "ACTIVE") return null;
  if (claims.session === undefined) {
    // Existing sessions remain valid until the password is first changed. New credentials require a binding.
    if (account.mat_khau.startsWith(localPasswordPrefix) || account.mat_khau === googleOnlyPassword) return null;
  } else if (typeof claims.session !== "string" || !/^[a-f0-9]{64}$/.test(claims.session) ||
      !timingSafeEqual(Buffer.from(claims.session, "hex"), Buffer.from(binding(account), "hex"))) return null;
  return { ma_tk: claims.ma_tk, vai_tro: account.vai_tro, session: claims.session };
}

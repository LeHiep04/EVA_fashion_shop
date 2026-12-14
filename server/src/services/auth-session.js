import jwt from "jsonwebtoken";
import db from "../config/database.js";
import { readOrderId } from "../utils/order-id.js";
import { isExistingPassword } from "../utils/auth-input.js";
import { adminAccessSeconds, adminAudience, adminMfaConfig as mfa } from "../config/admin-mfa.js";
import { equalBuffer, openTotp, passwordBinding } from "./admin-mfa-crypto.js";
import { accountIdSql, readSessionId, verifyCustomerSession } from "./customer-session.js";
export { accountIdSql } from "./customer-session.js";

export const localPasswordPrefix = "eva:bcrypt:v1:";
export const googleOnlyPassword = "eva:google-only:v1";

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

async function verifyAdminSession(token) {
  if (!mfa.enabled) return null;
  let claims;
  try {
    claims = jwt.verify(token, mfa.jwtKey, { algorithms: ["HS256"], issuer: mfa.issuer, audience: adminAudience });
  } catch { return null; }
  const id = readOrderId(claims?.ma_tk);
  const sid = readSessionId(claims?.sid);
  if (!id || !sid || claims.vai_tro !== "ADMIN" || claims.token_use !== "admin_access" ||
      !Array.isArray(claims.amr) || claims.amr.length !== 2 || claims.amr[0] !== "pwd" || claims.amr[1] !== "otp" ||
      !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) ||
      !Number.isSafeInteger(claims.mfa_at) || Math.abs(claims.mfa_at - claims.iat) > 2 ||
      claims.iat > Math.floor(Date.now() / 1000) + 5 || claims.exp - claims.iat !== adminAccessSeconds ||
      typeof claims.mfa_version !== "string" || !/^[1-9]\d{0,19}$/.test(claims.mfa_version) ||
      typeof claims.session !== "string" || !/^[a-f0-9]{64}$/.test(claims.session)) return null;
  const [[account]] = await db.execute(`SELECT CAST(t.ma_tk AS CHAR) ma_tk,t.mat_khau,t.vai_tro,t.trang_thai,
    s.status,CAST(s.mfa_version AS CHAR) version,s.factor_id,s.secret_key_id,s.secret_iv,s.secret_ciphertext,s.secret_tag
    FROM tai_khoan t JOIN admin_mfa_state s ON t.ma_tk=s.ma_tk
    JOIN auth_sessions a ON a.ma_tk=t.ma_tk AND a.auth_version=t.auth_version
    WHERE t.ma_tk=${accountIdSql} AND a.session_id=? AND a.role='ADMIN'
      AND a.revoked_at IS NULL AND a.expires_at>UTC_TIMESTAMP(6)`, [id,sid]);
  if (account?.vai_tro !== "ADMIN" || account.trang_thai !== "ACTIVE" || account.status !== "ACTIVE" ||
      account.version !== claims.mfa_version || !equalBuffer(Buffer.from(claims.session, "hex"), passwordBinding(account, "access"))) return null;
  openTotp(id, account.factor_id, account.secret_key_id, account.secret_iv, account.secret_ciphertext, account.secret_tag);
  return { ma_tk: id, vai_tro: "ADMIN", mfaVerified: true, mfaVersion: account.version, sessionId: claims.sid };
}

export async function verifyAuthSession(token) {
  if (typeof token !== "string" || token.length > 4096) return null;
  // The untrusted type is only a dispatch hint. Each verifier checks its own signed profile.
  let profile;
  try { profile = jwt.decode(token)?.token_use; } catch { return null; }
  if (profile === "admin_access") return verifyAdminSession(token);
  return profile === "customer_access" ? verifyCustomerSession(token) : null;
}

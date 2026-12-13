import { createHmac, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import db from "../config/database.js";
import { readOrderId } from "../utils/order-id.js";
import { isExistingPassword } from "../utils/auth-input.js";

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
  return jwt.sign({ ma_tk: account.ma_tk, vai_tro: account.vai_tro, session: binding(account) }, process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: process.env.JWT_EXPIRES_IN || "7d" });
}

export async function verifyAuthSession(token) {
  let claims;
  try { claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] }); }
  catch { return null; }
  const id = readOrderId(claims?.ma_tk);
  if (!id || !["CUSTOMER", "ADMIN"].includes(claims.vai_tro)) return null;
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

import { createHmac, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import db from "../config/database.js";
import { customerIssuer, customerAudience, customerSessionConfig as config, readSessionSecret } from "../config/customer-session.js";
import { readOrderId, serializeOrderId } from "../utils/order-id.js";

export const accountIdSql = "CAST(CAST(? AS DECIMAL(20,0)) AS UNSIGNED)";
export const readSessionId = value => typeof value === "string" && /^[a-f0-9]{32}$/.test(value) ? Buffer.from(value, "hex") : null;
const hash = (purpose, ...values) => {
  const mac = createHmac("sha256", config.key).update("eva-session-v1:" + purpose + "\0");
  for (const value of values) mac.update(value);
  return mac.digest();
};

export class SessionError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

export async function sessionTransaction(work) {
  const connection = await db.getConnection();
  let discarded = false;
  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try { await connection.rollback(); } catch { discarded = true; connection.destroy(); }
    throw error;
  } finally { if (!discarded) connection.release(); }
}

export async function lockSessionAccount(connection, accountId) {
  const [[account]] = await connection.execute(`SELECT CAST(ma_tk AS CHAR) ma_tk, mat_khau, vai_tro, trang_thai,
    CAST(auth_version AS CHAR) auth_version FROM tai_khoan WHERE ma_tk=${accountIdSql} FOR UPDATE`, [accountId]);
  return account;
}

export async function insertAuthSession(connection, account, seconds) {
  const sid = randomBytes(16);
  await connection.execute(`INSERT INTO auth_sessions (session_id,ma_tk,role,auth_version,created_at,expires_at)
    VALUES (?,${accountIdSql},?,?,UTC_TIMESTAMP(6),TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(6)))`,
  [sid, account.ma_tk, account.vai_tro, account.auth_version, seconds]);
  return sid;
}

function credentials(account, sid, bytes, remaining) {
  const expiresIn = Math.min(config.accessSeconds, remaining);
  const sessionId = sid.toString("hex");
  const token = jwt.sign({ sid: sessionId, vai_tro: "CUSTOMER", token_use: "customer_access" }, process.env.JWT_SECRET,
    { algorithm: "HS256", issuer: customerIssuer, audience: customerAudience, subject: String(account.ma_tk), expiresIn });
  return { token, sessionId, expiresIn, refresh: bytes.toString("base64url"), refreshExpiresIn: remaining };
}

export async function issueCustomerSession(connection, account) {
  if (!config.enabled) throw new SessionError(503, "SESSION_UNAVAILABLE");
  if (account?.vai_tro !== "CUSTOMER" || account.trang_thai !== "ACTIVE") throw new SessionError(401, "SESSION_INVALID");
  const sid = await insertAuthSession(connection, account, config.sessionSeconds);
  const bytes = randomBytes(32);
  await addRefresh(connection, sid, hash("token", bytes), 0);
  return credentials(account, sid, bytes, config.sessionSeconds);
}

function addRefresh(connection, sid, digest, generation) {
  return connection.execute(`INSERT INTO auth_refresh_tokens (token_hash,session_id,generation,created_at)
    VALUES (?,?,?,UTC_TIMESTAMP(6))`, [digest,sid,generation]);
}

export async function verifyCustomerSession(token) {
  if (!config.enabled) return null;
  let claims;
  try { claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"], issuer: customerIssuer, audience: customerAudience }); }
  catch { return null; }
  const id = readOrderId(claims?.sub);
  const sid = readSessionId(claims?.sid);
  if (!id || !sid || claims.vai_tro !== "CUSTOMER" || claims.token_use !== "customer_access" ||
      !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) || claims.exp <= claims.iat ||
      claims.exp - claims.iat > 1800 || claims.iat > Math.floor(Date.now()/1000) + 5) return null;
  const [[row]] = await db.execute(`SELECT 1 FROM auth_sessions s JOIN tai_khoan t ON t.ma_tk=s.ma_tk
    WHERE s.session_id=? AND t.ma_tk=${accountIdSql} AND s.role='CUSTOMER' AND t.vai_tro='CUSTOMER'
      AND t.trang_thai='ACTIVE' AND s.auth_version=t.auth_version AND s.revoked_at IS NULL AND s.expires_at>UTC_TIMESTAMP(6)`, [sid,id]);
  return row ? { ma_tk: serializeOrderId(id), vai_tro: "CUSTOMER", sessionId: claims.sid } : null;
}

export async function rotateCustomerSession(raw, attempt, getUser) {
  const bytes = readSessionSecret(raw);
  const nonce = readSessionSecret(attempt);
  if (!config.enabled) throw new SessionError(503, "SESSION_UNAVAILABLE");
  if (!bytes || !nonce) throw new SessionError(401, "SESSION_INVALID");
  const digest = hash("token", bytes);
  const nonceHash = hash("nonce", nonce);
  const result = await sessionTransaction(async connection => {
    const [[owner]] = await connection.execute(`SELECT r.session_id, CAST(s.ma_tk AS CHAR) ma_tk
      FROM auth_refresh_tokens r JOIN auth_sessions s ON s.session_id=r.session_id WHERE r.token_hash=?`, [digest]);
    if (!owner) return null;
    const account = await lockSessionAccount(connection, owner.ma_tk);
    const sid = owner.session_id;
    const [[session]] = await connection.execute(`SELECT role,CAST(auth_version AS CHAR) auth_version,revoked_at,
      FLOOR(TIMESTAMPDIFF(MICROSECOND,UTC_TIMESTAMP(6),expires_at)/1000000) remaining
      FROM auth_sessions WHERE session_id=? FOR UPDATE`, [sid]);
    if (!session || session.role !== "CUSTOMER" || session.revoked_at || Number(session.remaining) < 1 ||
        account?.vai_tro !== "CUSTOMER" || account.trang_thai !== "ACTIVE" || account.auth_version !== session.auth_version) return null;

    const [[presented]] = await connection.execute(`SELECT generation,used_at,rotation_nonce_hash,
      used_at>UTC_TIMESTAMP(6)-INTERVAL ? SECOND AS retryable FROM auth_refresh_tokens WHERE token_hash=? FOR UPDATE`, [config.retrySeconds,digest]);
    const [[latest]] = await connection.execute(`SELECT token_hash,generation,
      created_at>UTC_TIMESTAMP(6)-INTERVAL ? SECOND AS recent
      FROM auth_refresh_tokens WHERE session_id=? ORDER BY generation DESC LIMIT 1 FOR UPDATE`, [config.retrySeconds,sid]);
    if (!presented || !latest) return null;
    const current = latest.token_hash.equals(digest) && !presented.used_at;
    const derive = () => hash("successor", sid, bytes, nonce);
    let replacement;
    if (current) {
      const [[previous]] = await connection.execute("SELECT rotation_nonce_hash FROM auth_refresh_tokens WHERE session_id=? AND generation=?", [sid, latest.generation - 1]);
      if (latest.recent && previous?.rotation_nonce_hash?.equals(nonceHash)) replacement = bytes;
      else {
        replacement = derive();
        await connection.execute("UPDATE auth_refresh_tokens SET used_at=UTC_TIMESTAMP(6),rotation_nonce_hash=? WHERE token_hash=?", [nonceHash,digest]);
        await addRefresh(connection,sid,hash("token",replacement),latest.generation+1);
      }
    } else if (presented.used_at && presented.retryable) {
      if (presented.generation + 1 !== latest.generation || !presented.rotation_nonce_hash?.equals(nonceHash)) return { conflict: true };
      replacement = derive();
      if (!latest.token_hash.equals(hash("token",replacement))) return null;
    } else {
      await connection.execute("UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(6) WHERE session_id=? AND revoked_at IS NULL", [sid]);
      return null;
    }
    return { ...credentials(account,sid,replacement,Number(session.remaining)), user: await getUser(account.ma_tk,connection) };
  });
  if (result?.conflict) throw new SessionError(409, "SESSION_ROTATION_CONFLICT");
  if (!result) throw new SessionError(401, "SESSION_INVALID");
  return result;
}

export async function revokeCustomerCookie(raw) {
  const bytes = readSessionSecret(raw);
  if (!config.enabled || !bytes) return;
  await db.execute(`UPDATE auth_sessions s JOIN auth_refresh_tokens r ON r.session_id=s.session_id
    SET s.revoked_at=UTC_TIMESTAMP(6) WHERE r.token_hash=? AND s.role='CUSTOMER' AND s.revoked_at IS NULL`, [hash("token",bytes)]);
}

export async function revokePresentedSession({ sessionId, ma_tk, vai_tro }) {
  await db.execute(`UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(6)
    WHERE session_id=? AND ma_tk=${accountIdSql} AND role=? AND revoked_at IS NULL`, [readSessionId(sessionId),ma_tk,vai_tro]);
}

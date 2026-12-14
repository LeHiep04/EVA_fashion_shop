import { randomBytes } from "node:crypto";
import db from "../config/database.js";
import { adminMfaConfig } from "../config/admin-mfa.js";
import { accountIdSql } from "./auth-session.js";
import { digestChallenge, equalBuffer, passwordBinding, randomChallenge, sealTotp } from "./admin-mfa-crypto.js";

export const loginSeconds = 180;
const enrollSeconds = 600;
export const grantSeconds = 900;
const maxFailures = 10;
const maxChallengeFailures = 5;

export class MfaError extends Error {
  constructor(status, code, retryAfter) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export async function transaction(work) {
  if (!adminMfaConfig.enabled) throw new MfaError(503, "MFA_UNAVAILABLE");
  const dbConn = await db.getConnection();
  try {
    await dbConn.beginTransaction();
    const value = await work(dbConn);
    await dbConn.commit();
    return value;
  } catch (error) {
    await dbConn.rollback();
    throw error;
  } finally { dbConn.release(); }
}

export async function lockAdmin(dbConn, id, create = false) {
  const [[account]] = await dbConn.execute(`SELECT CAST(ma_tk AS CHAR) ma_tk, email, mat_khau, vai_tro, trang_thai,
    CAST(auth_version AS CHAR) auth_version
    FROM tai_khoan WHERE ma_tk=${accountIdSql} FOR UPDATE`, [id]);
  if (account?.vai_tro !== "ADMIN" || account.trang_thai !== "ACTIVE") throw new MfaError(401, "MFA_INVALID");
  if (create) await dbConn.execute(`INSERT INTO admin_mfa_state (ma_tk, updated_at) VALUES (${accountIdSql}, UTC_TIMESTAMP(6))
    ON DUPLICATE KEY UPDATE updated_at=updated_at`, [id]);
  const [[state]] = await dbConn.execute(`SELECT *, CAST(mfa_version AS CHAR) version,
     IFNULL(GREATEST(0, CEIL(TIMESTAMPDIFF(MICROSECOND, UTC_TIMESTAMP(6),
      TIMESTAMPADD(SECOND, 600, failed_window_started_at)) / 1000000)), 0) retry_seconds
    FROM admin_mfa_state WHERE ma_tk=${accountIdSql} FOR UPDATE`, [id]);
  if (!state) throw new MfaError(401, "MFA_INVALID");
  return { dbConn, account, state };
}

export async function audit(ctx, event, result = "OK", operator, approval) {
  const { dbConn, account } = ctx;
  await dbConn.execute(`INSERT INTO admin_mfa_audit
    (occurred_at,target_ma_tk,actor_kind,actor_ma_tk,operator_ref,approval_ref,request_id,event_type,result_code)
    VALUES (UTC_TIMESTAMP(6),${accountIdSql},?,?,?, ?,?,?,?)`,
  [account.ma_tk, operator ? "OPERATOR" : "ACCOUNT", operator ? null : account.ma_tk,
    operator ?? null, approval ?? null, randomBytes(16), event, result]);
}

export async function lookupChallenge(ctx, hash, purpose) {
  const { dbConn, account, state } = ctx;
  const [[row]] = await dbConn.execute(`SELECT *, CAST(ma_tk AS CHAR) account_id, CAST(mfa_version AS CHAR) version,
    expires_at > UTC_TIMESTAMP(6) live FROM admin_mfa_challenges
    WHERE token_hash=? AND ma_tk=${accountIdSql} FOR UPDATE`, [hash, account.ma_tk]);
  if (!row || !purpose.includes(row.purpose)) throw new MfaError(401, "MFA_INVALID");
  if (!row.live || row.used_at || row.revoked_at || row.version !== state.version ||
      !equalBuffer(row.password_binding, passwordBinding(account, "challenge"))) {
    throw new MfaError(410, "MFA_CHALLENGE_ENDED");
  }
  return row;
}

export async function issueChallenge(ctx, purpose, { enrollment, approval } = {}) {
  const { dbConn, account, state } = ctx;
  const token = randomChallenge();
  const hash = digestChallenge(token);
  let pending = [null, null, null, null, null];
  if (enrollment) {
    const factor = randomBytes(16);
    pending = [factor, ...sealTotp(enrollment.secret, account.ma_tk, factor, hash)];
  }
  const ttl = enrollment ? enrollSeconds : approval ? grantSeconds : loginSeconds;
  await dbConn.execute(`INSERT INTO admin_mfa_challenges
    (token_hash,ma_tk,purpose,enroll_mode,mfa_version,password_binding,approval_ref,created_at,expires_at,
     pending_factor_id,pending_key_id,pending_iv,pending_ciphertext,pending_tag)
    VALUES (?,${accountIdSql},?,?,?,?,?,UTC_TIMESTAMP(6),TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(6)),?,?,?,?,?)`,
  [hash, account.ma_tk, purpose, enrollment?.mode ?? null, state.version, passwordBinding(account, "challenge"),
    approval ?? null, ttl, ...pending]);
  return { challenge: token, expiresIn: ttl };
}

const clearPending = "pending_factor_id=NULL,pending_key_id=NULL,pending_iv=NULL,pending_ciphertext=NULL,pending_tag=NULL";

export async function consumeChallenge(ctx, row, revoke = false) {
  const ended = revoke ? "revoked_at" : "used_at";
  const [result] = await ctx.dbConn.execute(`UPDATE admin_mfa_challenges SET ${ended}=UTC_TIMESTAMP(6), ${clearPending}
    WHERE token_hash=? AND used_at IS NULL AND revoked_at IS NULL`, [row.token_hash]);
  if (result.affectedRows !== 1) throw new MfaError(410, "MFA_CHALLENGE_ENDED");
}

export async function revokeChallenges(ctx, purpose = null) {
  await ctx.dbConn.execute(`UPDATE admin_mfa_challenges SET revoked_at=UTC_TIMESTAMP(6), ${clearPending}
    WHERE ma_tk=${accountIdSql} AND used_at IS NULL AND revoked_at IS NULL AND (? IS NULL OR purpose=?)`,
  [ctx.account.ma_tk, purpose, purpose]);
}

export async function enforceChallengeCap(ctx, purpose, max) {
  const [rows] = await ctx.dbConn.execute(`SELECT
    GREATEST(1, CEIL(TIMESTAMPDIFF(MICROSECOND,UTC_TIMESTAMP(6),expires_at)/1000000)) retry_seconds
    FROM admin_mfa_challenges WHERE ma_tk=${accountIdSql} AND mfa_version=? AND purpose=? AND
      expires_at>UTC_TIMESTAMP(6) AND used_at IS NULL AND revoked_at IS NULL
      ORDER BY expires_at LIMIT ? FOR UPDATE`,
  [ctx.account.ma_tk, ctx.state.version, purpose, max]);
  if (rows.length >= max) throw new MfaError(429, "AUTH_RATE_LIMITED", Number(rows[0].retry_seconds));
}

export function enforceAccountBudget({ state }) {
  if (Number(state.retry_seconds) && state.failed_attempts >= maxFailures) {
    throw new MfaError(429, "AUTH_RATE_LIMITED", Number(state.retry_seconds));
  }
}

export async function recordAccountFailure({ dbConn, account, state }) {
  const retry = Number(state.retry_seconds);
  const count = retry ? state.failed_attempts + 1 : 1;
  await dbConn.execute(`UPDATE admin_mfa_state SET failed_attempts=?,
    failed_window_started_at=IF(?, failed_window_started_at, UTC_TIMESTAMP(6)), updated_at=UTC_TIMESTAMP(6)
    WHERE ma_tk=${accountIdSql}`, [count, Boolean(retry), account.ma_tk]);
  return count >= maxFailures ? new MfaError(429, "AUTH_RATE_LIMITED", retry || 600) : null;
}

export async function recordFailure(ctx, challenge, event, result = "INVALID") {
  const limited = await recordAccountFailure(ctx);
  const challengeCount = challenge.failed_attempts + 1;
  await ctx.dbConn.execute("UPDATE admin_mfa_challenges SET failed_attempts=? WHERE token_hash=?",
    [challengeCount, challenge.token_hash]);
  if (challengeCount >= maxChallengeFailures) await consumeChallenge(ctx, challenge, true);
  await audit(ctx, event, result);
  if (limited) return limited;
  return challengeCount >= maxChallengeFailures
    ? new MfaError(410, "MFA_CHALLENGE_ENDED") : new MfaError(401, "MFA_CODE_INVALID");
}

export async function withChallenge(token, purposes, work, admin) {
  const hash = digestChallenge(token);
  if (!hash) throw new MfaError(401, "MFA_INVALID");
  const result = await transaction(async dbConn => {
    const [[hint]] = await dbConn.execute("SELECT CAST(ma_tk AS CHAR) account_id FROM admin_mfa_challenges WHERE token_hash=?", [hash]);
    if (!hint || (admin && String(admin.ma_tk) !== hint.account_id)) throw new MfaError(401, "MFA_INVALID");
    const ctx = await lockAdmin(dbConn, hint.account_id);
    if (admin && (ctx.state.status !== "ACTIVE" || admin.mfaVersion !== ctx.state.version)) throw new MfaError(401, "MFA_INVALID");
    ctx.challenge = await lookupChallenge(ctx, hash, purposes);
    enforceAccountBudget(ctx);
    return work(ctx);
  });
  // A rejected code still commits its attempt count and audit record.
  if (result instanceof MfaError) throw result;
  return result;
}

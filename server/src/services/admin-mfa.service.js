import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import db from "../config/database.js";
import { adminAccessSeconds, adminAudience, adminMfaConfig as config } from "../config/admin-mfa.js";
import { isExistingPassword } from "../utils/auth-input.js";
import { accountHasPassword, accountIdSql, bcryptHash, canComparePassword } from "./auth-session.js";
import { insertAuthSession } from "./customer-session.js";
import {
  digestChallenge, findTotpStep, newRecoveryCode, newTotpSecret, openTotp,
  otpFingerprint, passwordBinding, recoveryHash, sealTotp, setupQr,
} from "./admin-mfa-crypto.js";
import {
  audit, consumeChallenge, enforceAccountBudget, enforceChallengeCap, issueChallenge, lockAdmin, lookupChallenge, MfaError,
  recordAccountFailure, recordFailure, revokeChallenges, transaction, withChallenge,
} from "./admin-mfa-store.js";

export async function startAdminLogin(matched) {
  return transaction(async dbConn => {
    const ctx = await lockAdmin(dbConn, matched.ma_tk, true);
    if (ctx.account.mat_khau !== matched.mat_khau) throw new MfaError(401, "MFA_INVALID");
    await enforceChallengeCap(ctx, "LOGIN", 3);
    const issued = await issueChallenge(ctx, "LOGIN");
    return { mfaRequired: true, ...issued, flow: ctx.state.status === "ACTIVE" ? "verify" : "setup",
      canRecover: Boolean(ctx.state.recovery_set_id) };
  });
}

async function checkCurrentOtp(ctx, code) {
  const { dbConn, account, state } = ctx;
  if (state.status !== "ACTIVE") throw new MfaError(401, "MFA_INVALID");
  const secret = openTotp(account.ma_tk, state.factor_id, state.secret_key_id,
    state.secret_iv, state.secret_ciphertext, state.secret_tag);
  const [[{ epoch }]] = await dbConn.query("SELECT FLOOR(UNIX_TIMESTAMP(NOW(6))) AS epoch");
  const step = await findTotpStep(secret, code, Number(epoch));
  if (step === null) return "INVALID";
  if (BigInt(step) <= BigInt(state.last_accepted_step)) return "REPLAY";
  const fingerprint = otpFingerprint(account.ma_tk, state.factor_id, code);
  const [[prior]] = await dbConn.execute(`SELECT expires_at > UTC_TIMESTAMP(6) live FROM admin_mfa_otp_uses
    WHERE ma_tk=${accountIdSql} AND factor_id=? AND otp_mac=? FOR UPDATE`, [account.ma_tk, state.factor_id, fingerprint]);
  if (prior?.live) return "REPLAY";
  await writeReplay(ctx, state.factor_id, fingerprint);
  await dbConn.execute(`UPDATE admin_mfa_state SET last_accepted_step=?, updated_at=UTC_TIMESTAMP(6)
    WHERE ma_tk=${accountIdSql}`, [step, account.ma_tk]);
  return null;
}

function writeReplay({ dbConn, account }, factor, fingerprint) {
  return dbConn.execute(`INSERT INTO admin_mfa_otp_uses (ma_tk,factor_id,otp_mac,expires_at)
    VALUES (${accountIdSql},?,?,TIMESTAMPADD(SECOND,120,UTC_TIMESTAMP(6)))
    ON DUPLICATE KEY UPDATE expires_at=TIMESTAMPADD(SECOND,120,UTC_TIMESTAMP(6))`,
  [account.ma_tk, factor, fingerprint]);
}

export async function verifyAdminLogin(token, code) {
  const proof = await withChallenge(token, ["LOGIN"], async ctx => {
    const failure = await checkCurrentOtp(ctx, code);
    if (failure) return recordFailure(ctx, ctx.challenge, "LOGIN_TOTP", failure);
    await consumeChallenge(ctx, ctx.challenge);
    await audit(ctx, "LOGIN_TOTP");
    const sessionId = (await insertAuthSession(ctx.dbConn,ctx.account,adminAccessSeconds)).toString("hex");
    return { account: ctx.account, version: ctx.state.version, sessionId };
  });
  const { account, version, sessionId } = proof;
  const tokenValue = jwt.sign({
    ma_tk: account.ma_tk, sid: sessionId, vai_tro: "ADMIN", token_use: "admin_access", amr: ["pwd", "otp"],
    mfa_at: Math.floor(Date.now() / 1000), mfa_version: version, session: passwordBinding(account, "access").toString("hex"),
  }, config.jwtKey, { algorithm: "HS256", issuer: config.issuer, audience: adminAudience, expiresIn: adminAccessSeconds });
  return { id: account.ma_tk, email: account.email, token: tokenValue, sessionId, expiresIn: adminAccessSeconds };
}

async function issueEnrollment(ctx, mode, approval) {
  const secret = newTotpSecret();
  const issued = await issueChallenge(ctx, "ENROLL", { enrollment: { mode, secret }, approval });
  return { ...issued, secret, id: ctx.account.ma_tk };
}

async function enrollmentView({ id, secret, ...issued }) {
  return { ...issued, setupKey: secret, qr: await setupQr(secret, id) };
}

export async function startApprovedEnrollment(token, grant) {
  const issued = await withChallenge(token, ["LOGIN"], async ctx => {
    const purpose = ctx.state.status === "UNENROLLED" ? "BOOTSTRAP_GRANT" : "RESET_GRANT";
    if (ctx.state.status === "ACTIVE") throw new MfaError(401, "MFA_INVALID");
    let grantRow;
    const hash = digestChallenge(grant);
    try { if (hash) grantRow = await lookupChallenge(ctx, hash, [purpose]); }
    catch (error) { if (!(error instanceof MfaError)) throw error; }
    if (!grantRow?.approval_ref) return recordFailure(ctx, ctx.challenge, "ENROLL_GRANT");
    await enforceChallengeCap(ctx, "ENROLL", 1);
    await consumeChallenge(ctx, ctx.challenge);
    await consumeChallenge(ctx, grantRow);
    await audit(ctx, "ENROLL_GRANT", "OK", null, grantRow.approval_ref);
    return issueEnrollment(ctx, purpose === "BOOTSTRAP_GRANT" ? "BOOTSTRAP" : "RESET", grantRow.approval_ref);
  });
  return enrollmentView(issued);
}

async function invalidateFactor(ctx, clearCodes) {
  const { dbConn, account, state } = ctx;
  await dbConn.execute(`UPDATE admin_mfa_state SET status='RESET_REQUIRED', mfa_version=mfa_version+1,
    factor_id=NULL, secret_key_id=NULL, secret_iv=NULL, secret_ciphertext=NULL, secret_tag=NULL,
    activated_at=NULL, last_accepted_step=NULL, updated_at=UTC_TIMESTAMP(6),
    recovery_set_id=IF(?,NULL,recovery_set_id),
    failed_attempts=IF(?,0,failed_attempts), failed_window_started_at=IF(?,NULL,failed_window_started_at)
    WHERE ma_tk=${accountIdSql}`, [clearCodes, clearCodes, clearCodes, account.ma_tk]);
  if (clearCodes) await dbConn.execute(`DELETE FROM admin_mfa_recovery_codes WHERE ma_tk=${accountIdSql}`, [account.ma_tk]);
  await revokeChallenges(ctx);
  state.version = String(BigInt(state.version) + 1n);
}

export async function recoverAdmin(token, code) {
  const issued = await withChallenge(token, ["LOGIN"], async ctx => {
    const { dbConn, account, state, challenge } = ctx;
    const hash = recoveryHash(account.ma_tk, state.recovery_set_id, code);
    if (state.status === "UNENROLLED" || !hash) return recordFailure(ctx, challenge, "RECOVERY_CODE");
    const [result] = await dbConn.execute(`UPDATE admin_mfa_recovery_codes SET used_at=UTC_TIMESTAMP(6)
      WHERE ma_tk=${accountIdSql} AND recovery_set_id=? AND code_hash=? AND used_at IS NULL`,
    [account.ma_tk, state.recovery_set_id, hash]);
    if (result.affectedRows !== 1) return recordFailure(ctx, challenge, "RECOVERY_CODE");
    await consumeChallenge(ctx, challenge);
    await invalidateFactor(ctx, false);
    await audit(ctx, "RECOVERY_CODE");
    return issueEnrollment(ctx, "RECOVERY");
  });
  return enrollmentView(issued);
}

async function replaceCodes({ dbConn, account }, set) {
  await dbConn.execute(`DELETE FROM admin_mfa_recovery_codes WHERE ma_tk=${accountIdSql}`, [account.ma_tk]);
  const codes = Array.from({ length: 8 }, newRecoveryCode);
  await dbConn.execute(`INSERT INTO admin_mfa_recovery_codes (ma_tk,recovery_set_id,code_hash,created_at) VALUES
    ${codes.map(() => `(${accountIdSql},?,?,UTC_TIMESTAMP(6))`).join(",")}`,
  codes.flatMap(code => [account.ma_tk, set, recoveryHash(account.ma_tk, set, code)]));
  return codes;
}

export function confirmEnrollment(token, code) {
  return withChallenge(token, ["ENROLL"], async ctx => {
    const { account, state, challenge, dbConn } = ctx;
    const expectedStatus = { BOOTSTRAP: "UNENROLLED", RESET: "RESET_REQUIRED", RECOVERY: "RESET_REQUIRED", ROTATE: "ACTIVE" };
    if (expectedStatus[challenge.enroll_mode] !== state.status) throw new MfaError(401, "MFA_INVALID");
    const factor = challenge.pending_factor_id;
    const secret = openTotp(account.ma_tk, factor, challenge.pending_key_id, challenge.pending_iv,
      challenge.pending_ciphertext, challenge.pending_tag, challenge.token_hash);
    const [[{ epoch }]] = await dbConn.query("SELECT FLOOR(UNIX_TIMESTAMP(NOW(6))) AS epoch");
    const step = await findTotpStep(secret, code, Number(epoch));
    if (step === null) return recordFailure(ctx, challenge, "ENROLL_CONFIRM");
    const set = randomBytes(16);
    const recoveryCodes = await replaceCodes(ctx, set);
    await dbConn.execute(`UPDATE admin_mfa_state SET status='ACTIVE', mfa_version=mfa_version+1, factor_id=?,
      recovery_set_id=?, secret_key_id=?, secret_iv=?, secret_ciphertext=?, secret_tag=?, last_accepted_step=?,
      activated_at=UTC_TIMESTAMP(6), updated_at=UTC_TIMESTAMP(6) WHERE ma_tk=${accountIdSql}`,
    [factor, set, ...sealTotp(secret, account.ma_tk, factor), step, account.ma_tk]);
    await writeReplay(ctx, factor, otpFingerprint(account.ma_tk, factor, code));
    await consumeChallenge(ctx, challenge);
    await revokeChallenges(ctx);
    await audit(ctx, "ENROLL_CONFIRM", "OK", null, challenge.approval_ref);
    return { recoveryCodes };
  });
}

export async function startManagementProof(user, password, action) {
  const purpose = { rotate: "ROTATE_PROOF", recoveryCodes: "REGEN_PROOF" }[action];
  if (!["ROTATE_PROOF", "REGEN_PROOF"].includes(purpose)) throw new MfaError(400, "MFA_INVALID");
  const id = String(user.ma_tk);
  const check = async dbConn => {
    const ctx = await lockAdmin(dbConn, id);
    if (ctx.state.status !== "ACTIVE" || ctx.state.version !== user.mfaVersion) throw new MfaError(401, "MFA_INVALID");
    enforceAccountBudget(ctx);
    return ctx;
  };
  const { account } = await transaction(check);
  const valid = isExistingPassword(password) && accountHasPassword(account) &&
    canComparePassword(password, account.mat_khau) && await bcrypt.compare(password, bcryptHash(account.mat_khau));
  const result = await transaction(async dbConn => {
    const ctx = await check(dbConn);
    if (!valid || ctx.account.mat_khau !== account.mat_khau) {
      const limited = await recordAccountFailure(ctx);
      await audit(ctx, "MANAGEMENT_PASSWORD", "INVALID");
      return limited ?? new MfaError(401, "MFA_CODE_INVALID");
    }
    await enforceChallengeCap(ctx, purpose, 1);
    return issueChallenge(ctx, purpose);
  });
  if (result instanceof MfaError) throw result;
  return result;
}

export async function rotateAdminFactor(user, token, code) {
  const issued = await withChallenge(token, ["ROTATE_PROOF"], async ctx => {
    const failure = await checkCurrentOtp(ctx, code);
    if (failure) return recordFailure(ctx, ctx.challenge, "ROTATE_TOTP", failure);
    await revokeChallenges(ctx, "ENROLL");
    await consumeChallenge(ctx, ctx.challenge);
    await audit(ctx, "ROTATE_TOTP");
    return issueEnrollment(ctx, "ROTATE");
  }, user);
  return enrollmentView(issued);
}

export function regenerateAdminCodes(user, token, code) {
  return withChallenge(token, ["REGEN_PROOF"], async ctx => {
    const failure = await checkCurrentOtp(ctx, code);
    if (failure) return recordFailure(ctx, ctx.challenge, "REGEN_TOTP", failure);
    const set = randomBytes(16);
    const recoveryCodes = await replaceCodes(ctx, set);
    await ctx.dbConn.execute(`UPDATE admin_mfa_state SET recovery_set_id=?, mfa_version=mfa_version+1,
      updated_at=UTC_TIMESTAMP(6) WHERE ma_tk=${accountIdSql}`, [set, ctx.account.ma_tk]);
    await consumeChallenge(ctx, ctx.challenge);
    await revokeChallenges(ctx);
    await audit(ctx, "REGEN_TOTP");
    return { recoveryCodes };
  }, user);
}

export function issueOperatorGrant({ action, id, operator, ticket }) {
  return transaction(async dbConn => {
    const ctx = await lockAdmin(dbConn, id, true);
    if (action === "reset") await invalidateFactor(ctx, true);
    else if (action === "bootstrap" && ctx.state.status === "UNENROLLED") await revokeChallenges(ctx);
    else throw new MfaError(409, "MFA_INVALID");
    const purpose = action === "reset" ? "RESET_GRANT" : "BOOTSTRAP_GRANT";
    await audit(ctx, purpose, "OK", operator, ticket);
    return issueChallenge(ctx, purpose, { approval: ticket });
  });
}

export async function cleanupAdminMfa() {
  if (!config.enabled) return;
  await db.query("DELETE FROM admin_mfa_challenges WHERE expires_at<=UTC_TIMESTAMP(6) ORDER BY expires_at LIMIT 500");
  await db.query("DELETE FROM admin_mfa_otp_uses WHERE expires_at<=UTC_TIMESTAMP(6) ORDER BY expires_at LIMIT 500");
}

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { userInfo } from "node:os";
import bcrypt from "bcrypt";
import { generate } from "otplib";

const fixturePassword = "Fixture-only Admin credential";

export async function configureFixtureMfa(sql, database) {
  // Call only after the harness has verified the disposable DB identity.
  assert.match(database, /^eva_[a-z0-9_]+$/);
  const [[{ schema_name }]] = await sql.query("SELECT DATABASE() AS schema_name");
  assert.equal(schema_name, database);
  const ddl = await readFile(new URL("../../migrations/012_create_admin_mfa.sql", import.meta.url), "utf8");
  for (const statement of ddl.split(";").map(part => part.trim()).filter(Boolean)) await sql.query(statement);
  const sessions = await readFile(new URL("../../migrations/015_create_auth_sessions.sql", import.meta.url), "utf8");
  for (const statement of sessions.split(";").map(part => part.trim()).filter(Boolean)) await sql.query(statement);
  const key = () => randomBytes(32).toString("base64url");
  const env = {
    ADMIN_MFA_MODE: "enforced", ADMIN_MFA_ENV_ID: "fixture", ADMIN_MFA_ACTIVE_KEY_ID: "fixture-key",
    ADMIN_MFA_ENCRYPTION_KEYS: JSON.stringify({ "fixture-key": key() }),
    ADMIN_MFA_JWT_SECRET: key(), ADMIN_MFA_MAC_KEY: key(), ADMIN_MFA_OPERATOR_OS_USER: userInfo().username,
    CUSTOMER_SESSION_KEY: key(),
  };
  Object.assign(process.env, env);
  return env;
}

export async function fixtureCustomerSession(sql, id) {
  const [[{ name, port }]] = await sql.query("SELECT DATABASE() AS name, @@port AS port");
  assert.match(name, /^eva_[a-z0-9_]+$/);
  assert.notEqual(Number(port),3306);
  const { issueCustomerSession, lockSessionAccount } = await import("../../src/services/customer-session.js");
  await sql.beginTransaction();
  try {
    const session = await issueCustomerSession(sql,await lockSessionAccount(sql,id));
    await sql.commit();
    return session.token;
  } catch (error) { await sql.rollback(); throw error; }
}

export function fixtureMfaRequest(origin, transport) {
  return async (path, body, ip) => {
    const response = await transport(origin + "/api" + path, {
      method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json",
        Origin: "http://localhost:5176", "X-EVA-Session":"1", ...(ip && { "X-Forwarded-For": ip }) },
    });
    return { status: response.status, data: await response.json() };
  };
}

export async function fixtureOtp(sql, secret, offset = 0) {
  const [[{ step }]] = await sql.query("SELECT FLOOR(UNIX_TIMESTAMP(NOW(6))/30) AS step");
  return generate({ secret, epoch: (Number(step) + offset) * 30 });
}

export async function fixtureGrant(action, id) {
  const { runOperator } = await import("../../scripts/admin-mfa-operator.mjs");
  let output;
  await runOperator([action, "--account", String(id), "--ticket", "fixture-ticket", "--environment",
    process.env.ADMIN_MFA_ENV_ID, "--database", process.env.DB_NAME], {
    isTTY: true, write: value => { output = value.split("\n")[1]; },
  });
  assert.equal(typeof output, "string");
  return output;
}

export async function fixtureAdminLogin({ sql, request, id = 1, ip, email, password = fixturePassword, prepare = true }) {
  if (!email) {
    const [[row]] = await sql.execute("SELECT email FROM tai_khoan WHERE ma_tk=?", [id]);
    email = row.email;
  }
  if (prepare) {
    const hash = await bcrypt.hash(password, 10);
    await sql.execute("UPDATE tai_khoan SET mat_khau=? WHERE ma_tk=? AND vai_tro='ADMIN'", [hash, id]);
  }
  const post = async (path, body, status) => {
    const result = await request(path, body, ip);
    assert.equal(result.status, status, path + " fixture status");
    return result.data;
  };
  const grant = await fixtureGrant("bootstrap", id);
  let proof = await post("/auth/login", { email, mat_khau: password }, 202);
  assert.equal(proof.token, undefined);
  const setup = await post("/auth/mfa/enroll/start", { challenge: proof.challenge, grant }, 200);
  const code = await fixtureOtp(sql, setup.setupKey, -1);
  const { recoveryCodes } = await post("/auth/mfa/enroll/confirm", { challenge: setup.challenge, code }, 200);
  proof = await post("/auth/login", { email, mat_khau: password }, 202);
  const session = await post("/auth/mfa/verify", { challenge: proof.challenge, code: await fixtureOtp(sql, setup.setupKey) }, 200);
  return { ...session, secret: setup.setupKey, recoveryCodes };
}

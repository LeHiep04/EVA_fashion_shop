import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { generateSecret, verify } from "otplib";
import { generateTOTP } from "@otplib/uri";
import QRCode from "qrcode";
import { adminMfaConfig as config } from "../config/admin-mfa.js";

const totp = { algorithm: "sha1", digits: 6, period: 30 };
const encode = (...values) => JSON.stringify(values);

export const newTotpSecret = () => generateSecret({ length: 20 });
export const randomChallenge = () => randomBytes(32).toString("base64url");
export const digestChallenge = value => {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value)) return null;
  const bytes = Buffer.from(value, "base64url");
  if (bytes.length !== 32 || bytes.toString("base64url") !== value) return null;
  return createHash("sha256").update(bytes).digest();
};

function mac(purpose, ...values) {
  return createHmac("sha256", config.macKey).update(encode(purpose, config.environment, ...values)).digest();
}

export const passwordBinding = (account, purpose) => purpose === "challenge"
  ? mac(purpose, String(account.ma_tk), account.mat_khau, account.auth_version)
  : mac(purpose, String(account.ma_tk), account.mat_khau);
export const otpFingerprint = (id, factor, code) => mac("otp", String(id), factor.toString("hex"), code);
export const equalBuffer = (left, right) => Buffer.isBuffer(left) && Buffer.isBuffer(right) &&
  left.length === right.length && timingSafeEqual(left, right);

function associatedData(id, factor, challenge) {
  return Buffer.from(encode("eva-admin-totp-v1", config.environment, String(id), factor.toString("hex"),
    challenge ? "pending" : "active", challenge?.toString("hex") ?? null));
}

export function sealTotp(secret, id, factor, challenge) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", config.keys.get(config.activeKeyId), iv, { authTagLength: 16 });
  cipher.setAAD(associatedData(id, factor, challenge));
  const ciphertext = Buffer.concat([cipher.update(secret, "ascii"), cipher.final()]);
  return [config.activeKeyId, iv, ciphertext, cipher.getAuthTag()];
}

export function openTotp(id, factor, keyId, iv, ciphertext, tag, challenge) {
  const key = config.keys.get(keyId);
  if (!key) throw new Error("ADMIN_MFA_KEY_UNAVAILABLE");
  const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  decipher.setAAD(associatedData(id, factor, challenge));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("ascii");
}

export async function findTotpStep(secret, code, epoch) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const result = await verify({ secret, token: code, epoch, epochTolerance: 30, ...totp });
  return result.valid ? result.timeStep : null;
}

export function newRecoveryCode() {
  return randomBytes(16).toString("hex").toUpperCase().match(/.{8}/g).join("-");
}

export function recoveryHash(id, set, value) {
  if (typeof value !== "string" || !set) return null;
  const normalized = value.replace(/[- ]/g, "").toUpperCase();
  return /^[A-F0-9]{32}$/.test(normalized) ? createHash("sha256")
    .update(encode("eva-recovery-v1", String(id), set.toString("hex"), normalized)).digest() : null;
}

export function setupQr(secret, id) {
  const uri = generateTOTP({ issuer: "EVA Fashion Admin (" + config.environment + ")", label: "Admin " + id,
    secret, ...totp });
  return QRCode.toDataURL(uri, { width: 256, margin: 3, errorCorrectionLevel: "M" });
}

import { randomUUID } from "node:crypto";
import { getCurrentUser } from "../services/auth.service.js";
import {
  confirmEnrollment, recoverAdmin, regenerateAdminCodes, rotateAdminFactor,
  startApprovedEnrollment, startManagementProof, verifyAdminLogin,
} from "../services/admin-mfa.service.js";
import { MfaError } from "../services/admin-mfa-store.js";
import { authRateLimited } from "../middlewares/auth-rate-limit.js";
import { refreshCookie, replaceBrowserCustomer } from "./session.controller.js";

const messages = {
  MFA_INVALID: "Phiên xác thực không hợp lệ. Vui lòng đăng nhập lại.",
  MFA_CHALLENGE_ENDED: "Phiên xác thực đã hết hạn hoặc đã kết thúc. Vui lòng đăng nhập lại.",
  MFA_CODE_INVALID: "Thông tin xác thực không chính xác hoặc đã được sử dụng.",
  MFA_UNAVAILABLE: "Không thể xác thực quản trị lúc này. Vui lòng thử lại hoặc liên hệ vận hành.",
};

export function sendMfaError(res, cause) {
  if (cause instanceof MfaError && cause.status === 429) return authRateLimited(res, cause.retryAfter);
  const publicError = cause instanceof MfaError ? cause : new MfaError(503, "MFA_UNAVAILABLE");
  const requestId = randomUUID();
  if (publicError.status >= 500) console.warn("ADMIN_MFA_UNAVAILABLE", requestId);
  return res.status(publicError.status).json({ success: false, code: publicError.code,
    message: messages[publicError.code], ...(publicError.status >= 500 ? { requestId } : {}) });
}

function mfaAction(fields, execute) {
  return async (req, res) => {
    const body = req.body;
    if (!body || Object.keys(body).length !== fields.length ||
        fields.some(field => !Object.hasOwn(body, field) || typeof body[field] !== "string")) {
      return sendMfaError(res, new MfaError(400, "MFA_INVALID"));
    }
    try {
      const result = await execute(body, req, res);
      return res.json({ success: true, ...result });
    } catch (error) { return sendMfaError(res, error); }
  };
}

export const verifyAdmin = remember => mfaAction(["challenge", "code"], async ({ challenge, code }, req, res) => {
  const { id, token, email, expiresIn, sessionId } = await verifyAdminLogin(challenge, code);
  const user = await getCurrentUser(id);
  if (user.vai_tro !== "ADMIN") throw new MfaError(401, "MFA_INVALID");
  await remember(res, email);
  if (refreshCookie(req)) await replaceBrowserCustomer(req,res);
  return { user, token, expiresIn, sessionId };
});

export const startEnrollment = mfaAction(["challenge", "grant"], ({ challenge, grant }) => startApprovedEnrollment(challenge, grant));
export const finishEnrollment = mfaAction(["challenge", "code"], ({ challenge, code }) => confirmEnrollment(challenge, code));
export const recover = mfaAction(["challenge", "code"], ({ challenge, code }) => recoverAdmin(challenge, code));
export const managementProof = mfaAction(["password", "action"], ({ password, action }, req) =>
  startManagementProof(req.user, password, action));
export const rotate = mfaAction(["challenge", "code"], ({ challenge, code }, req) => rotateAdminFactor(req.user, challenge, code));
export const regenerate = mfaAction(["challenge", "code"], ({ challenge, code }, req) => regenerateAdminCodes(req.user, challenge, code));

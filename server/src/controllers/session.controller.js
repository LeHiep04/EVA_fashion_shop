import { customerSessionConfig as config } from "../config/customer-session.js";
import { getCurrentUser } from "../services/auth.service.js";
import { revokeCustomerCookie, revokePresentedSession, rotateCustomerSession, SessionError, verifyCustomerSession } from "../services/customer-session.js";

const name = config.production ? "__Host-eva-refresh" : "eva_refresh_local";
const options = { httpOnly: true, secure: config.production, sameSite: "strict", path: config.production ? "/" : "/api/auth" };

export function refreshCookie(req) {
  const header = req.get("Cookie");
  if (!header || header.length > 8192) return null;
  const matches = header.split(";").map(part => part.trim()).filter(part => part.startsWith(name + "="));
  return matches.length === 1 ? matches[0].slice(name.length + 1) : null;
}

export function requireSessionOrigin(req, res, next) {
  const origin = req.get("Origin");
  const host = req.get("Host");
  const sessionHeader = req.get("X-EVA-Session");

  const validHost =
    !config.production ||
    host === (config.proxyHost || config.apiHost);

  if (
    !config.origins.has(origin) ||
    sessionHeader !== "1" ||
    !validHost
  ) {
    return res.status(403).json({
      success: false,
      code: "SESSION_ORIGIN",
      message: "Nguồn yêu cầu phiên đăng nhập không hợp lệ.",
    });
  }

  next();
}

export function checkBrowserLogin(req, res, next) {
  // Cookie sessions fail closed when unconfigured. Password + MFA remains usable independently.
  if (!config.enabled) return next();
  return requireSessionOrigin(req,res,next);
}

export function clearRefreshCookie(res) {
  res.clearCookie(name,options);
}

export function sendCustomerSession(res, { refresh, refreshExpiresIn, ...data }) {
  res.cookie(name,refresh,{...options,maxAge:refreshExpiresIn*1000});
  return res.json({success:true,...data});
}

export async function replaceBrowserCustomer(req, res) {
  await revokeCustomerCookie(refreshCookie(req));
  clearRefreshCookie(res);
}

export async function refreshSession(req, res) {
  try {
    const result=await rotateCustomerSession(refreshCookie(req),req.get("X-EVA-Refresh-Nonce"),getCurrentUser);
    return sendCustomerSession(res,result);
  } catch (error) {
    const status=error instanceof SessionError ? error.status : 503;
    const code=error instanceof SessionError ? error.code : "SESSION_UNAVAILABLE";
    // A late refresh error must not overwrite a cookie set by a different tab.
    return res.status(status).json({ success:false,code,message: status === 409
      ? "Phiên đang được làm mới ở cửa sổ khác." : "Không thể làm mới phiên đăng nhập." });
  }
}

export async function logoutCustomer(req, res) {
  try {
    const bearer = req.get("Authorization");
    if (bearer?.startsWith("Bearer ") && bearer.length <= 4096) {
      const session = await verifyCustomerSession(bearer.slice(7));
      if (session) await revokePresentedSession(session);
    }
    await replaceBrowserCustomer(req,res);
    return res.sendStatus(204);
  } catch {
    return res.status(503).json({success:false,code:"SESSION_UNAVAILABLE",message:"Chưa thể thu hồi phiên. Vui lòng thử lại."});
  }
}

export async function logoutAdmin(req, res) {
  try {
    await revokePresentedSession(req.user);
    return res.sendStatus(204);
  } catch {
    return res.status(503).json({success:false,code:"SESSION_UNAVAILABLE",message:"Chưa thể thu hồi phiên. Vui lòng thử lại."});
  }
}

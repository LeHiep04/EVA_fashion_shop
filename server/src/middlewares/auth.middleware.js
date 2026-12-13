
import { verifyAuthSession } from "../services/auth-session.js";

export const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      success: false,
      ...(res.locals.shipmentEndpoint || res.locals.paymentEndpoint || res.locals.tryOnEndpoint ? { code: "AUTH_REQUIRED" } : {}),
      message: "Vui lòng đăng nhập.",
    });
  }

  let user;
  try { user = await verifyAuthSession(token); }
  catch { return res.status(503).json({ success: false, message: "Không thể kiểm tra phiên đăng nhập lúc này." }); }
  if (!user) {
    return res.status(401).json({
      success: false,
      ...(res.locals.shipmentEndpoint || res.locals.paymentEndpoint || res.locals.tryOnEndpoint ? { code: "AUTH_INVALID" } : {}),
      message: "Token không hợp lệ hoặc đã hết hạn.",
    });
  }
  req.user = user;
  return next();
};

export const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.vai_tro) || (req.user.vai_tro === "ADMIN" && req.user.mfaVerified !== true)) {
      return res.status(403).json({
        success: false,
      ...(res.locals.shipmentEndpoint || res.locals.paymentEndpoint || res.locals.tryOnEndpoint ? { code: "AUTH_FORBIDDEN" } : {}),
        message: "Bạn không có quyền truy cập.",
      });
    }

    next();
  };
};

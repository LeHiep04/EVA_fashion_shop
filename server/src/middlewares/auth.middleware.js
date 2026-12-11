
import jwt from "jsonwebtoken";

export const authenticateToken = (req, res, next) => {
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

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    req.user = decoded;

    next();
  } catch {
    return res.status(401).json({
      success: false,
      ...(res.locals.shipmentEndpoint || res.locals.paymentEndpoint || res.locals.tryOnEndpoint ? { code: "AUTH_INVALID" } : {}),
      message: "Token không hợp lệ hoặc đã hết hạn.",
    });
  }
};

export const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.vai_tro)) {
      return res.status(403).json({
        success: false,
      ...(res.locals.shipmentEndpoint || res.locals.paymentEndpoint || res.locals.tryOnEndpoint ? { code: "AUTH_FORBIDDEN" } : {}),
        message: "Bạn không có quyền truy cập.",
      });
    }

    next();
  };
};

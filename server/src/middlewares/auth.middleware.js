
import jwt from "jsonwebtoken";

export const authenticateToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Vui lòng đăng nhập.",
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const ma_nd = decoded.ma_nd ?? decoded.ma_tk;
    req.user = { ...decoded, ma_nd, ma_tk: ma_nd };

    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: "Token không hợp lệ hoặc đã hết hạn.",
    });
  }
};

export const optionalAuthenticateToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const ma_nd = decoded.ma_nd ?? decoded.ma_tk;
    req.user = { ...decoded, ma_nd, ma_tk: ma_nd };
  } catch {
    // Bỏ qua token không hợp lệ để khách vãng lai vẫn dùng được tính năng công khai
  }

  next();
};

export const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.vai_tro)) {
      return res.status(403).json({
        success: false,
        message: "Bạn không có quyền truy cập.",
      });
    }

    next();
  };
};

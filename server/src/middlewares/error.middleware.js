/**
 * [File]: error.middleware.js
 * [Khu vực]: Backend Middleware
 * [Mô tả]: Middleware gom lỗi tập trung: ẩn stack trace khi lỗi >= 500, trả JSON chuẩn tiếng Việt
 * [Hàm / Thành phần chính]: errorMiddleware, statusCode
 */
export function errorMiddleware(error, req, res, next) {
  console.error("Server error:", error);

  if (res.headersSent) {
    return next(error);
  }

  const statusCode = error.status || error.statusCode || 500;

  res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500
        ? "Đã xảy ra lỗi máy chủ."
        : error.message || "Yêu cầu không hợp lệ.",
  });
}
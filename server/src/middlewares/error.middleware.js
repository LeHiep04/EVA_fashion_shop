
import { ShippingAddressError } from "../utils/shipping-address-error.js";

export function errorMiddleware(error, req, res, next) {
  const isShippingAddressError = error instanceof ShippingAddressError;

  const statusCode = error.status || error.statusCode || 500;

  // Chỉ ghi thông tin kỹ thuật an toàn, không ghi toàn bộ error.
  if (!isShippingAddressError) {
    const errorCode =
      typeof error.code === "string" &&
      /^[A-Z][A-Z0-9_]{0,63}$/.test(error.code)
        ? error.code
        : "UNEXPECTED_ERROR";

    console.error("Server error:", {
      code: errorCode,
      status: Number.isInteger(statusCode) ? statusCode : 500,
    });
  }

  if (res.headersSent) {
    return next(error);
  }

  if (isShippingAddressError) {
    return res.status(error.status).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }

  return res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500
        ? "Đã xảy ra lỗi máy chủ."
        : error.message || "Yêu cầu không hợp lệ.",
  });
}

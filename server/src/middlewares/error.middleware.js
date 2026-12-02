import { ShippingAddressError } from "../utils/shipping-address-error.js";

export function errorMiddleware(error, req, res, next) {
  const isShippingAddressError = error instanceof ShippingAddressError;
  if (!isShippingAddressError) console.error("Server error:", error);

  if (res.headersSent) {
    return next(error);
  }

  if (isShippingAddressError) {
    return res.status(error.status).json({ success: false, code: error.code, message: error.message });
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

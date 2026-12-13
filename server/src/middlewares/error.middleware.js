
import { ShippingAddressError } from "../utils/shipping-address-error.js";
import { ShipmentError } from "../utils/shipment-error.js";

export function errorMiddleware(error, req, res, next) {
  const hasPublicErrorCode = error instanceof ShippingAddressError || error instanceof ShipmentError;

  const rawStatus = error.status || error.statusCode;
  const statusCode = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;

  // Chỉ ghi thông tin kỹ thuật an toàn, không ghi toàn bộ error.
  if (!hasPublicErrorCode) {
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

  if (hasPublicErrorCode) {
    return res.status(error.status).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }

  if (res.locals.shipmentEndpoint) {
    return res.status(statusCode).json({
      success: false,
      code: "SHIPMENT_REQUEST_FAILED",
      message: statusCode >= 500 ? "Không thể xử lý vận đơn lúc này." : "Yêu cầu vận đơn không hợp lệ.",
    });
  }

  return res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500
        ? "Đã xảy ra lỗi máy chủ."
        : statusCode === 413
          ? "Nội dung yêu cầu quá lớn."
          : statusCode === 429
            ? "Quá nhiều yêu cầu. Vui lòng thử lại sau."
            : "Yêu cầu không hợp lệ.",
  });
}

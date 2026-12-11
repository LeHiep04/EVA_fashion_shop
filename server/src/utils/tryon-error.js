const errors = {
  TRYON_REQUEST_INVALID: [400, "Yêu cầu thử đồ không hợp lệ."],
  TRYON_PRODUCT_NOT_FOUND: [404, "Không tìm thấy sản phẩm."],
  TRYON_JOB_NOT_FOUND: [404, "Không tìm thấy yêu cầu thử đồ."],
  TRYON_ROUTE_NOT_FOUND: [404, "Không tìm thấy đường dẫn thử đồ."],
  TRYON_CONSENT_OUTDATED: [409, "Vui lòng xác nhận lại điều khoản thử đồ."],
  TRYON_KEY_EXPIRED: [410, "Khóa yêu cầu đã hết hạn tra cứu."],
  TRYON_IMAGE_EXPIRED: [410, "Ảnh thử đồ đã hết hạn."],
  TRYON_IMAGE_MISSING: [410, "Ảnh thử đồ không còn khả dụng."],
  TRYON_KEY_CONFLICT: [409, "Khóa yêu cầu đã được dùng cho nội dung khác."],
  TRYON_IMAGE_TOO_LARGE: [413, "Ảnh vượt giới hạn dung lượng hoặc kích thước."],
  TRYON_IMAGE_FORMAT: [415, "Chỉ hỗ trợ ảnh JPEG, PNG và WebP."],
  TRYON_IMAGE_INVALID: [422, "Nội dung ảnh không hợp lệ."],
  TRYON_PRODUCT_UNSUPPORTED: [422, "Sản phẩm hoặc ảnh sản phẩm không hỗ trợ thử đồ."],
  TRYON_RATE_LIMIT: [429, "Hệ thống đang xử lý ảnh khác."],
  TRYON_DAILY_GLOBAL_LIMIT: [429, "Hệ thống đã hết lượt thử đồ trong ngày."],
  TRYON_DAILY_CUSTOMER_LIMIT: [429, "Bạn đã hết lượt thử đồ trong ngày."],
  TRYON_GLOBAL_BUSY: [429, "Các slot thử đồ đang được sử dụng."],
  TRYON_CUSTOMER_BUSY: [429, "Bạn đang có yêu cầu thử đồ đang xử lý."],
  TRYON_ADMISSION_UNKNOWN: [503, "Chưa xác nhận được yêu cầu. Hãy kiểm tra lại bằng cùng khóa."],
  TRYON_DISABLED: [503, "Tính năng thử đồ đang tắt."],
  TRYON_UNAVAILABLE: [503, "Tính năng thử đồ chưa sẵn sàng."],
  TRYON_STORAGE_UNAVAILABLE: [503, "Kho ảnh thử đồ chưa sẵn sàng."],
  AUTH_FORBIDDEN: [403, "Bạn không có quyền truy cập."],
};

export class TryOnError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function sendTryOnError(res, code) {
  const [status, message] = errors[code];
  return res.status(status).json({ success: false, code, message });
}

export function tryOnErrorHandler(error, _req, res, next) {
  if (res.headersSent) return next(new TryOnError("TRYON_UNAVAILABLE"));
  return sendTryOnError(res, error instanceof TryOnError && Object.hasOwn(errors, error.code)
    ? error.code : "TRYON_UNAVAILABLE");
}

/**
 * Middleware giới hạn tần suất request theo IP (in-memory, không phụ thuộc thư viện ngoài)
 * Dùng để bảo vệ các endpoint nhạy cảm khỏi brute-force hoặc spam tài nguyên AI.
 */
export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 30,
  message = "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
} = {}) {
  const hits = new Map();

  // Dọn các bản ghi hết hạn định kỳ để tránh tăng bộ nhớ khi chạy lâu dài
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }, Math.max(windowMs, 60 * 1000));
  if (typeof cleanupTimer.unref === "function") {
    cleanupTimer.unref();
  }

  return (req, res, next) => {
    const forwarded = req.headers["x-forwarded-for"];
    const clientIp =
      (typeof forwarded === "string" ? forwarded.split(",")[0]?.trim() : "") ||
      req.ip ||
      req.socket?.remoteAddress ||
      "unknown";

    const now = Date.now();
    const current = hits.get(clientIp);

    if (!current || current.resetAt <= now) {
      hits.set(clientIp, { count: 1, resetAt: now + windowMs });
      return next();
    }

    current.count += 1;
    if (current.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        success: false,
        message,
      });
    }

    return next();
  };
}

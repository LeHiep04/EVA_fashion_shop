/**
 * [File]: tryon.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module tryon.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: extractClientIp, forwarded, handleVirtualTryOn, userFile, primaryGarmentUrl, resolvedGarmentInputUrl, clientIp, result
 */
import {
  assertTryOnQuotaAvailable,
  consumeTryOnQuota,
  deleteTryOnHistoryItem,
  generateVirtualTryOn,
  getPrimaryProductImageUrl,
  getTryOnHistoryByAccount,
  getTryOnQuotaStatus,
  saveTryOnHistory,
} from "../services/tryon.service.js";

function extractClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
}

/**
 * POST /api/try-on
 * Nhận FormData (userImage file + garmentImageUrl + category + productId) hoặc JSON
 */
export async function handleVirtualTryOn(req, res) {
  try {
    const userFile = req.file || null;
    const {
      garmentImageUrl,
      category,
      garmentPhotoType,
      mode,
      userImageUrl,
      productId,
    } = req.body || {};

    if (!userFile && !userImageUrl) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng chọn ảnh chân dung hoặc ảnh toàn thân của bạn (JPG, PNG, WEBP, tối đa 5MB).",
      });
    }

    const primaryGarmentUrl = productId
      ? await getPrimaryProductImageUrl(productId)
      : null;
    const resolvedGarmentInputUrl = primaryGarmentUrl || garmentImageUrl;

    if (!resolvedGarmentInputUrl) {
      return res.status(400).json({
        success: false,
        message: "Thiếu đường dẫn ảnh đại diện sản phẩm cần thử.",
      });
    }

    const clientIp = extractClientIp(req);
    await assertTryOnQuotaAvailable({
      ma_tk: req.user?.ma_tk,
      clientIp,
    });

    const result = await generateVirtualTryOn({
      userFile,
      userImageUrl,
      garmentImageUrl: resolvedGarmentInputUrl,
      category,
      garmentPhotoType,
      mode,
    });

    let quota = null;
    try {
      quota = await consumeTryOnQuota({
        ma_tk: req.user?.ma_tk,
        clientIp,
      });
    } catch (quotaErr) {
      console.warn("[Try-On Quota] Không thể cập nhật lượt thử đồ:", quotaErr?.message);
    }

    let savedRecord = null;
    if (req.user?.ma_tk && productId) {
      try {
        savedRecord = await saveTryOnHistory({
          ma_tk: req.user.ma_tk,
          productId,
          userImageUrl: result.modelImageUrl,
          garmentImageUrl: result.garmentImageUrl || resolvedGarmentInputUrl,
          resultImageUrl: result.imageUrl,
        });
      } catch (saveErr) {
        console.warn("[Try-On History] Không thể lưu lịch sử thử đồ:", saveErr?.message);
      }
    }

    return res.json({
      success: true,
      imageUrl: savedRecord?.url_anh_ket_qua || result.imageUrl,
      savedToHistory: Boolean(savedRecord),
      jobId: savedRecord?.ma_job || null,
      quota,
    });
  } catch (error) {
    const statusCode = error?.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      message:
        error?.message ||
        "Đã xảy ra lỗi khi xử lý thử đồ ảo. Bạn vui lòng thử lại sau.",
    });
  }
}

/**
 * GET /api/try-on/quota
 */
export async function getTryOnQuota(req, res) {
  try {
    const quota = await getTryOnQuotaStatus({
      ma_tk: req.user?.ma_tk,
      clientIp: extractClientIp(req),
    });
    return res.json({ success: true, data: quota });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error?.message || "Không thể kiểm tra lượt thử đồ.",
    });
  }
}

/**
 * GET /api/try-on/history
 * Lấy danh sách lịch sử thử đồ của người dùng đang đăng nhập
 */
export async function getMyTryOnHistory(req, res, next) {
  try {
    const items = await getTryOnHistoryByAccount(req.user.ma_tk);
    return res.json({
      success: true,
      data: items,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/try-on/history/:jobId
 * Xóa 1 mục khỏi lịch sử thử đồ
 */
export async function deleteMyTryOnHistory(req, res, next) {
  try {
    const { jobId } = req.params;
    const deleted = await deleteTryOnHistoryItem(req.user.ma_tk, jobId);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy mục lịch sử thử đồ này.",
      });
    }

    return res.json({
      success: true,
      message: "Đã xóa khỏi lịch sử thử đồ.",
    });
  } catch (error) {
    next(error);
  }
}

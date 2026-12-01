import { generateVirtualTryOn } from "../services/tryon.service.js";

/**
 * POST /api/try-on
 * Nhận FormData (userImage file + garmentImageUrl + category) hoặc JSON
 */
export async function handleVirtualTryOn(req, res) {
  try {
    const userFile = req.file || null;
    const { garmentImageUrl, category, userImageUrl } = req.body || {};

    if (!userFile && !userImageUrl) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng chọn ảnh chân dung hoặc ảnh toàn thân của bạn (JPG, PNG, WEBP, tối đa 5MB).",
      });
    }

    if (!garmentImageUrl) {
      return res.status(400).json({
        success: false,
        message: "Thiếu đường dẫn ảnh sản phẩm cần thử.",
      });
    }

    const result = await generateVirtualTryOn({
      userFile,
      userImageUrl,
      garmentImageUrl,
      category,
    });

    return res.json({
      success: true,
      imageUrl: result.imageUrl,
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

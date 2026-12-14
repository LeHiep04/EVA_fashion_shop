/**
 * [File]: payment.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module payment.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: handleSepayWebhook, authHeader, result, checkOrderPaymentStatus, data, getPublicSepayStatus, cfg
 */
import {
  getOrderPaymentStatus,
  getSepayConfig,
  processSepayWebhook,
  verifySepayWebhookAuth,
} from "../services/sepay.service.js";

/**
 * POST /api/payment/sepay-webhook
 * Endpoint nhận Webhook tự động từ máy chủ SePay khi khách chuyển khoản thành công
 */
export async function handleSepayWebhook(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!verifySepayWebhookAuth(authHeader)) {
      return res.status(401).json({
        success: false,
        message: "Webhook API Key không hợp lệ.",
      });
    }

    const result = await processSepayWebhook(req.body);
    return res.status(200).json(result);
  } catch (error) {
    console.error("[SePay Webhook Error]:", error);
    next(error);
  }
}

/**
 * GET /api/payment/orders/:id/status
 * Frontend gọi polling để kiểm tra xem SePay đã xác nhận chuyển khoản chưa
 */
export async function checkOrderPaymentStatus(req, res, next) {
  try {
    const data = await getOrderPaymentStatus(req.params.id, req.user);
    return res.json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/payment/sepay/config
 * Trả về trạng thái cấu hình SePay (không lộ API Key)
 */
export async function getPublicSepayStatus(req, res) {
  const cfg = getSepayConfig();
  return res.json({
    success: true,
    data: {
      configured: cfg.configured,
      bankCode: cfg.bankCode,
      accountName: cfg.accountName,
    },
  });
}

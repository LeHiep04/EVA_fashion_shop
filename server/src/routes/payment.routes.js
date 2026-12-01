import express from "express";
import {
  checkOrderPaymentStatus,
  getPublicSepayStatus,
  handleSepayWebhook,
} from "../controllers/payment.controller.js";
import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// Public webhook endpoint cho SePay (xác thực qua Header Authorization: Apikey <KEY>)
router.post("/sepay-webhook", handleSepayWebhook);

// Kiểm tra SePay đã cấu hình chưa
router.get("/sepay/config", getPublicSepayStatus);

// Kiểm tra trạng thái thanh toán của 1 đơn hàng
router.get(
  "/orders/:id/status",
  authenticateToken,
  authorizeRoles("CUSTOMER", "ADMIN"),
  checkOrderPaymentStatus
);

export default router;

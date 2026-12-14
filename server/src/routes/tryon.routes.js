/**
 * [File]: tryon.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module tryon.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: isTooLarge
 */
import express from "express";
import upload from "../middlewares/upload.middleware.js";
import {
  authenticateToken,
  authorizeRoles,
  optionalAuthenticateToken,
} from "../middlewares/auth.middleware.js";
import {
  deleteMyTryOnHistory,
  getMyTryOnHistory,
  getTryOnQuota,
  handleVirtualTryOn,
} from "../controllers/tryon.controller.js";

const router = express.Router();

// GET /api/try-on/quota — Kiểm tra số lượt thử đồ còn lại
router.get("/quota", optionalAuthenticateToken, getTryOnQuota);

// GET /api/try-on/history — Lấy lịch sử thử đồ của tài khoản đang đăng nhập
router.get(
  "/history",
  authenticateToken,
  authorizeRoles("CUSTOMER", "ADMIN"),
  getMyTryOnHistory
);

// DELETE /api/try-on/history/:jobId — Xóa 1 ảnh trong lịch sử thử đồ
router.delete(
  "/history/:jobId",
  authenticateToken,
  authorizeRoles("CUSTOMER", "ADMIN"),
  deleteMyTryOnHistory
);

// POST /api/try-on
router.post("/", optionalAuthenticateToken, (req, res, next) => {
  upload.single("userImage")(req, res, (err) => {
    if (err) {
      const isTooLarge = err.code === "LIMIT_FILE_SIZE";
      return res.status(400).json({
        success: false,
        message: isTooLarge
          ? "Ảnh tải lên vượt quá giới hạn tối đa 5MB. Vui lòng chọn ảnh nhẹ hơn."
          : err.message || "Tệp ảnh không hợp lệ. Chỉ hỗ trợ JPG, PNG hoặc WEBP.",
      });
    }
    next();
  });
}, handleVirtualTryOn);

export default router;

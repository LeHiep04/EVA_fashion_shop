/**
 * [File]: settings.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module settings.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
import express from "express";
import {
  getStoreSettings,
  updateStoreSettings,
} from "../controllers/settings.controller.js";
import upload from "../middlewares/upload.middleware.js";
import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// Public
router.get("/settings", getStoreSettings);

// Admin
router.get(
  "/admin/settings",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getStoreSettings
);

router.put(
  "/admin/settings",
  authenticateToken,
  authorizeRoles("ADMIN"),
  upload.single("logo"),
  updateStoreSettings
);

export default router;

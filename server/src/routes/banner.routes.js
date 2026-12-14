/**
 * [File]: banner.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module banner.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
import express from "express";
import {
  getBanners,
  createBanner,
  updateBanner,
  toggleBanner,
  deleteBanner,
} from "../controllers/banner.controller.js";
import upload from "../middlewares/upload.middleware.js";
import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// Public
router.get("/banners", getBanners);

// Admin
router.get(
  "/admin/banners",
  authenticateToken,
  authorizeRoles("ADMIN"),
  (req, res, next) => {
    req.query.all = "1";
    getBanners(req, res, next);
  }
);

router.post(
  "/admin/banners",
  authenticateToken,
  authorizeRoles("ADMIN"),
  upload.single("image"),
  createBanner
);

router.put(
  "/admin/banners/:id",
  authenticateToken,
  authorizeRoles("ADMIN"),
  upload.single("image"),
  updateBanner
);

router.patch(
  "/admin/banners/:id/toggle",
  authenticateToken,
  authorizeRoles("ADMIN"),
  toggleBanner
);

router.delete(
  "/admin/banners/:id",
  authenticateToken,
  authorizeRoles("ADMIN"),
  deleteBanner
);

export default router;

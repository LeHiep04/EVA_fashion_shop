/**
 * [File]: dashboard.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module dashboard.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
import express from "express";
import { getDashboardStats } from "../controllers/dashboard.controller.js";
import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

router.get(
  "/admin/dashboard",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getDashboardStats
);

export default router;

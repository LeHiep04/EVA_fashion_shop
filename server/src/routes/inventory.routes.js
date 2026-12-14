/**
 * [File]: inventory.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module inventory.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

import express from "express";

import {
  getInventory,
  getInventoryStats,
  updateInventory,
} from "../controllers/inventory.controller.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

router.use(authenticateToken, authorizeRoles("ADMIN"));

router.get("/stats", getInventoryStats);
router.get("/", getInventory);
router.patch("/:id", updateInventory);

export default router;

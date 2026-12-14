/**
 * [File]: customer.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module customer.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

import express from "express";

import {
  getCustomerStats,
  getCustomers,
  getCustomerById,
} from "../controllers/customer.controller.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

router.use(authenticateToken, authorizeRoles("ADMIN"));

router.get("/stats", getCustomerStats);
router.get("/", getCustomers);
router.get("/:id", getCustomerById);

export default router;

/**
 * [File]: order.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module order.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

import express from "express";

import {
  getOrders,
  getOrderById,
  getOrderStats,
  updateOrderStatus,
  refundOrder,
  getMyOrders,
  getMyOrderById,
  cancelMyOrder,
} from "../controllers/order.controller.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// API dành cho khách hàng & người dùng cá nhân (kể cả admin mua hàng)
router.get(
  "/my",
  authenticateToken,
  authorizeRoles("CUSTOMER", "ADMIN"),
  getMyOrders
);

router.get(
  "/my/:id",
  authenticateToken,
  authorizeRoles("CUSTOMER", "ADMIN"),
  getMyOrderById
);

router.patch(
  "/my/:id/cancel",
  authenticateToken,
  authorizeRoles("CUSTOMER", "ADMIN"),
  cancelMyOrder
);

// API dành cho quản trị viên
router.get(
  "/stats",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getOrderStats
);

router.get(
  "/",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getOrders
);

router.get(
  "/:id",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getOrderById
);

router.patch(
  "/:id/status",
  authenticateToken,
  authorizeRoles("ADMIN"),
  updateOrderStatus
);

router.patch(
  "/:id/refund",
  authenticateToken,
  authorizeRoles("ADMIN"),
  refundOrder
);

export default router;


import express from "express";

import {
  getOrders,
  getOrderById,
  getOrderStats,
  updateOrderStatus,
  getMyOrders,
  getMyOrderById,
} from "../controllers/order.controller.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// API dành cho khách hàng
router.get(
  "/my",
  authenticateToken,
  authorizeRoles("CUSTOMER"),
  getMyOrders
);

router.get(
  "/my/:id",
  authenticateToken,
  authorizeRoles("CUSTOMER"),
  getMyOrderById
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

export default router;

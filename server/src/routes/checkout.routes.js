/**
 * [File]: checkout.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module checkout.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

import express from "express";

import {
  createOrder,
  getMyAddresses,
  addMyAddress,
  editMyAddress,
  removeMyAddress,
  chooseDefaultAddress,
} from "../controllers/checkout.controller.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

router.use(authenticateToken, authorizeRoles("CUSTOMER", "ADMIN"));

// Quản lý địa chỉ
router.get("/addresses", getMyAddresses);
router.post("/addresses", addMyAddress);
router.put("/addresses/:id", editMyAddress);
router.delete("/addresses/:id", removeMyAddress);
router.patch("/addresses/:id/default", chooseDefaultAddress);

// Đặt hàng
router.post("/", createOrder);

export default router;

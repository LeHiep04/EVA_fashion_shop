/**
 * [File]: product.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module product.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

import express from "express";

import {
  getProducts,
  getProductById,
  getProductOptions,
  createProduct,
  getAdminProductById,
  updateProduct,
  deleteProduct,
  getAdminProducts,
  quickCreateOption,
} from "../controllers/product.controller.js";

import upload from "../middlewares/upload.middleware.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// API công khai
router.get("/options", getProductOptions);
router.get("/", getProducts);

// API chỉ dành cho ADMIN
router.get(
  "/admin",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getAdminProducts
);

router.get(
  "/admin/:id",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getAdminProductById
);

router.post(
  "/quick-option",
  authenticateToken,
  authorizeRoles("ADMIN"),
  quickCreateOption
);

router.post(
  "/",
  authenticateToken,
  authorizeRoles("ADMIN"),
  upload.array("images", 10),
  createProduct
);

router.put(
  "/:id",
  authenticateToken,
  authorizeRoles("ADMIN"),
  upload.array("images", 10),
  updateProduct
);

router.delete(
  "/:id",
  authenticateToken,
  authorizeRoles("ADMIN"),
  deleteProduct
);

router.get("/:id", getProductById);

export default router;


import express from "express";

import {
  getCategories,
  createCategory,
  updateCategory,
  hideCategory,
  restoreCategory,
} from "../controllers/category.controller.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// Công khai: xem danh mục
router.get("/", getCategories);

// Các API bên dưới chỉ ADMIN
router.post(
  "/",
  authenticateToken,
  authorizeRoles("ADMIN"),
  createCategory
);

router.put(
  "/:id",
  authenticateToken,
  authorizeRoles("ADMIN"),
  updateCategory
);

router.patch(
  "/:id/hide",
  authenticateToken,
  authorizeRoles("ADMIN"),
  hideCategory
);

router.patch(
  "/:id/restore",
  authenticateToken,
  authorizeRoles("ADMIN"),
  restoreCategory
);

export default router;

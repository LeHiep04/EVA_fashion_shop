/**
 * [File]: clothing-rack.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module clothing-rack.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
import express from "express";
import {
  getClothingRack,
  createClothingRackItem,
  updateClothingRackItem,
  toggleClothingRackItem,
  reorderClothingRack,
  deleteClothingRackItem,
} from "../controllers/clothing-rack.controller.js";
import upload from "../middlewares/upload.middleware.js";
import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// Public
router.get("/clothing-rack", getClothingRack);

// Admin
router.get(
  "/admin/clothing-rack",
  authenticateToken,
  authorizeRoles("ADMIN"),
  (req, res, next) => {
    req.query.all = "1";
    getClothingRack(req, res, next);
  }
);

router.post(
  "/admin/clothing-rack",
  authenticateToken,
  authorizeRoles("ADMIN"),
  upload.fields([
    { name: "front_image", maxCount: 1 },
    { name: "side_image", maxCount: 1 },
  ]),
  createClothingRackItem
);

router.patch(
  "/admin/clothing-rack/reorder",
  authenticateToken,
  authorizeRoles("ADMIN"),
  reorderClothingRack
);

router.put(
  "/admin/clothing-rack/:id",
  authenticateToken,
  authorizeRoles("ADMIN"),
  upload.fields([
    { name: "front_image", maxCount: 1 },
    { name: "side_image", maxCount: 1 },
  ]),
  updateClothingRackItem
);

router.patch(
  "/admin/clothing-rack/:id/toggle",
  authenticateToken,
  authorizeRoles("ADMIN"),
  toggleClothingRackItem
);

router.delete(
  "/admin/clothing-rack/:id",
  authenticateToken,
  authorizeRoles("ADMIN"),
  deleteClothingRackItem
);

export default router;

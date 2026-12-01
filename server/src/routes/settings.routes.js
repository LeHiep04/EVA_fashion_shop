import express from "express";
import {
  getStoreSettings,
  updateStoreSettings,
} from "../controllers/settings.controller.js";
import upload from "../middlewares/upload.middleware.js";
import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// Public
router.get("/settings", getStoreSettings);

// Admin
router.get(
  "/admin/settings",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getStoreSettings
);

router.put(
  "/admin/settings",
  authenticateToken,
  authorizeRoles("ADMIN"),
  upload.single("logo"),
  updateStoreSettings
);

export default router;

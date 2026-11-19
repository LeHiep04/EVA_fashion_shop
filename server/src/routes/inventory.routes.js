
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

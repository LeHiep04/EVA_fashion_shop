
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

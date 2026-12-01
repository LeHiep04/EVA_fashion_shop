import express from "express";
import {
  getActiveVouchers,
  getFeaturedFlashSale,
  applyVoucher,
  getAllVouchersAdmin,
  createVoucher,
  updateVoucher,
  toggleVoucherStatus,
  deleteVoucher,
} from "../controllers/voucher.controller.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// Public APIs
router.get("/active", getActiveVouchers);
router.get("/flash-sale", getFeaturedFlashSale);
router.post("/apply", applyVoucher);

// Admin APIs
router.get("/admin", authenticateToken, authorizeRoles("ADMIN"), getAllVouchersAdmin);
router.post("/admin", authenticateToken, authorizeRoles("ADMIN"), createVoucher);
router.put("/admin/:id", authenticateToken, authorizeRoles("ADMIN"), updateVoucher);
router.patch("/admin/:id/status", authenticateToken, authorizeRoles("ADMIN"), toggleVoucherStatus);
router.delete("/admin/:id", authenticateToken, authorizeRoles("ADMIN"), deleteVoucher);

export default router;

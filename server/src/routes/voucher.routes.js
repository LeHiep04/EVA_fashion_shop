import express from "express";
import {
  getActiveVouchers,
  getFeaturedFlashSale,
  applyVoucher,
  quoteCart,
  getAllVouchersAdmin,
  createVoucher,
  updateVoucher,
  toggleVoucherStatus,
  deleteVoucher,
  validateVoucherId,
} from "../controllers/voucher.controller.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

// Public APIs
router.get("/active", getActiveVouchers);
router.get("/flash-sale", getFeaturedFlashSale);
router.post("/quote", quoteCart);
router.post("/apply", applyVoucher);

// Admin APIs
router.use("/admin", authenticateToken, authorizeRoles("ADMIN"));
router.param("id", validateVoucherId);
router.get("/admin", getAllVouchersAdmin);
router.post("/admin", createVoucher);
router.put("/admin/:id", updateVoucher);
router.patch("/admin/:id/status", toggleVoucherStatus);
router.delete("/admin/:id", deleteVoucher);

export default router;


import express from "express";

import {
  createOrder,
  recoverOrder,
  quoteShipping,
  getMyAddresses,
  addMyAddress,
  editMyAddress,
  removeMyAddress,
  chooseDefaultAddress,
} from "../controllers/checkout.controller.js";
import { listDistricts, listProvinces, listWards } from "../controllers/shipping.controller.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();

router.use(authenticateToken, authorizeRoles("CUSTOMER"));
router.post("/recover", recoverOrder);

router.get("/address-catalog/provinces", listProvinces);
router.get("/address-catalog/provinces/:provinceId/districts", listDistricts);
router.get("/address-catalog/provinces/:provinceId/wards", listWards);

// Quản lý địa chỉ
router.get("/addresses", getMyAddresses);
router.post("/addresses", addMyAddress);
router.put("/addresses/:id", editMyAddress);
router.delete("/addresses/:id", removeMyAddress);
router.patch("/addresses/:id/default", chooseDefaultAddress);

// Báo giá vận chuyển và đặt hàng
router.post("/quote", quoteShipping);
router.post("/", createOrder);

export default router;

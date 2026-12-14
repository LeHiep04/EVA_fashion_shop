/**
 * [File]: shipping.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module shipping.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
import express from "express";
import {
  getProvinces,
  getDistricts,
  getWards,
  calculateFee,
  trackOrder,
} from "../controllers/shipping.controller.js";

const router = express.Router();

// Master data địa chỉ GHN
router.get("/provinces", getProvinces);
router.get("/districts/:provinceId", getDistricts);
router.get("/wards/:districtId", getWards);

// Tính phí vận chuyển & thời gian dự kiến
router.post("/calculate-fee", calculateFee);

// Theo dõi đơn hàng GHN theo mã vận đơn
router.get("/tracking/:orderCode", trackOrder);

export default router;

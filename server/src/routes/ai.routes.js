/**
 * [File]: ai.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module ai.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

import express from "express";

import {
  checkAIHealth,
  chat,
} from "../controllers/ai.controller.js";

const router = express.Router();

router.get("/health", checkAIHealth);
router.post("/chat", chat);

export default router;

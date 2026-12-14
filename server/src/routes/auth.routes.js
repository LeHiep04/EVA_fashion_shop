/**
 * [File]: auth.routes.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module auth.routes.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

import express from "express";

import {
  registerAccount,
  loginAccount,
  getMe,
  googleLogin,
  updateUserProfile,
  uploadUserAvatar,
  changeUserPassword,
} from "../controllers/auth.controller.js";

import { authenticateToken } from "../middlewares/auth.middleware.js";
import upload from "../middlewares/upload.middleware.js";

const router = express.Router();

router.post("/register", registerAccount);
router.post("/login", loginAccount);
router.post("/google", googleLogin);
router.get("/me", authenticateToken, getMe);
router.put("/profile", authenticateToken, updateUserProfile);
router.put("/change-password", authenticateToken, changeUserPassword);
router.post("/avatar", authenticateToken, upload.single("avatar"), uploadUserAvatar);

export default router;

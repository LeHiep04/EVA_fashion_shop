
import express from "express";

import {
  registerAccount,
  loginAccount,
  getMe,
  googleLogin,
} from "../controllers/auth.controller.js";

import { authenticateToken } from "../middlewares/auth.middleware.js";

const router = express.Router();

router.post("/register", registerAccount);
router.post("/login", loginAccount);
router.post("/google", googleLogin);
router.get("/me", authenticateToken, getMe);

export default router;

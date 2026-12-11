
import express from "express";

import {
  registerAccount,
  loginAccount,
  getMe,
  googleLogin,
  googleConfiguration,
  updateProfile,
  changePassword,
} from "../controllers/auth.controller.js";

import { authenticateToken, authorizeRoles } from "../middlewares/auth.middleware.js";

const router = express.Router();
router.use((_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });

router.post("/register", registerAccount);
router.post("/login", loginAccount);
router.post("/google", googleLogin);
router.get("/google/config", googleConfiguration);
router.get("/me", authenticateToken, getMe);
router.put("/me/profile", authenticateToken, authorizeRoles("CUSTOMER"), updateProfile);
router.put("/me/password", authenticateToken, authorizeRoles("CUSTOMER"), changePassword);

export default router;

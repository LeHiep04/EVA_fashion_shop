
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
import { readAuthRateConfig } from "../config/auth-rate-limit.js";
import { createAuthRateLimiter, readAuthEmailIdentity } from "../middlewares/auth-rate-limit.js";
import { finishEnrollment, managementProof, recover, regenerate, rotate, startEnrollment, verifyAdmin } from "../controllers/admin-mfa.controller.js";
import { checkBrowserLogin, logoutAdmin, logoutCustomer, refreshSession, requireSessionOrigin } from "../controllers/session.controller.js";

const router = express.Router();
const limits = createAuthRateLimiter(readAuthRateConfig());
const parse = express.json({ limit: "16kb", inflate: false });
router.use((_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });

router.post("/register", limits.edge("register"), parse, limits.handle("register", registerAccount, readAuthEmailIdentity));
router.post("/login", limits.edge("login"), checkBrowserLogin, parse, limits.handle("login", loginAccount, readAuthEmailIdentity));
router.post("/google", limits.edge("google"), requireSessionOrigin, parse, limits.handle("google", googleLogin));
router.get("/google/config", googleConfiguration);
router.get("/me", authenticateToken, getMe);
router.put("/me/profile", express.json({ limit: "1mb" }), authenticateToken, authorizeRoles("CUSTOMER"), updateProfile);
router.put("/me/password", limits.edge("password"), checkBrowserLogin, authenticateToken, authorizeRoles("CUSTOMER"), parse,
  limits.handle("password", changePassword, req => String(req.user.ma_tk)));
router.post("/session/refresh", limits.edge("refresh"), requireSessionOrigin, limits.handle("refresh",refreshSession));
router.post("/session/logout", limits.edge("refresh"), requireSessionOrigin, limits.handle("refresh",logoutCustomer));
router.post("/session/admin-logout", authenticateToken, authorizeRoles("ADMIN"), logoutAdmin);

router.use("/mfa", (_req, res, next) => { res.set("Referrer-Policy", "no-referrer").vary("Authorization"); next(); });
router.post("/mfa/verify", limits.edge("mfa_verify"), checkBrowserLogin, parse, limits.handle("mfa_verify", verifyAdmin(limits.remember)));
router.post("/mfa/recover", limits.edge("mfa_verify"), parse, limits.handle("mfa_verify", recover));
router.post("/mfa/enroll/start", limits.edge("mfa_setup"), parse, limits.handle("mfa_setup", startEnrollment));
router.post("/mfa/enroll/confirm", limits.edge("mfa_setup"), parse, limits.handle("mfa_setup", finishEnrollment));
router.use("/mfa/manage", limits.edge("mfa_setup"), authenticateToken, authorizeRoles("ADMIN"), parse);
router.post("/mfa/manage/challenge", limits.handle("mfa_setup", managementProof));
router.post("/mfa/manage/rotate", limits.handle("mfa_setup", rotate));
router.post("/mfa/manage/recovery-codes", limits.handle("mfa_setup", regenerate));

router.use((error, _req, res, next) => {
  if (res.headersSent || ![400, 413, 415].includes(error.status)) return next(error);
  res.status(error.status).json({ success: false, message: "Dữ liệu xác thực không hợp lệ." });
});

export default router;

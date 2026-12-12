import express from "express";
import { getStoreSettings, saveStoreSettings } from "../controllers/store-settings.controller.js";
import { authenticateToken, authorizeRoles } from "../middlewares/auth.middleware.js";
import { contentImage } from "../middlewares/content-image.middleware.js";
import { freeShippingThreshold } from "../config/shipping-policy.js";

const router = express.Router();

router.get("/", getStoreSettings);
router.get("/shipping-policy", (_req, res) => {
  res.set("Cache-Control", "no-store").json({ success: true, data: { threshold: freeShippingThreshold } });
});
router.use("/admin", authenticateToken, authorizeRoles("ADMIN"));
router.get("/admin", getStoreSettings);
router.put("/admin", contentImage("logo_image", 9), saveStoreSettings);

export default router;

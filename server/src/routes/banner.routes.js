import express from "express";
import { deleteBanner, getAdminBanners, getPublicBanners, moveBanner, saveBanner, setBannerVisibility } from "../controllers/banner.controller.js";
import { authenticateToken, authorizeRoles } from "../middlewares/auth.middleware.js";
import { contentImage } from "../middlewares/content-image.middleware.js";

const router = express.Router();
const image = contentImage("image", 7);

router.get("/", getPublicBanners);
router.use("/admin", authenticateToken, authorizeRoles("ADMIN"));
router.get("/admin", getAdminBanners);
router.post("/admin", image, saveBanner);
router.put("/admin/:id", image, saveBanner);
router.patch("/admin/:id/visibility", setBannerVisibility);
router.patch("/admin/:id/order", moveBanner);
router.delete("/admin/:id", deleteBanner);

export default router;

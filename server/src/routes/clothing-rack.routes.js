import express from "express";
import multer from "multer";
import {
  deleteClothingRackItem,
  getAdminClothingRack,
  getPublicClothingRack,
  moveClothingRackItem,
  saveClothingRackItem,
  setClothingRackVisibility,
} from "../controllers/clothing-rack.controller.js";
import { authenticateToken, authorizeRoles } from "../middlewares/auth.middleware.js";
import { createImageUpload, maxImageBytes } from "../middlewares/upload.middleware.js";

const router = express.Router();
// Multer signals an error at the byte limit. Allow files exactly 5 MB.
const uploadAngles = createImageUpload({ fileSize: maxImageBytes + 1, files: 2, fields: 5 }).fields([
  { name: "front_image", maxCount: 1 },
  { name: "side_image", maxCount: 1 },
]);

function parseImages(req, res, next) {
  uploadAngles(req, res, (error) => {
    const tooLarge = error?.code === "LIMIT_FILE_SIZE" ||
      Object.values(req.files ?? {}).some(([file]) => file.size > maxImageBytes);
    if (!error && !tooLarge) return next();

    return res.status(tooLarge ? 413 : 400).json({
      success: false,
      message: tooLarge
        ? "Mỗi ảnh không được vượt quá 5 MB."
        : error instanceof multer.MulterError
          ? "Chỉ gửi một ảnh mặt trước và một ảnh mặt nghiêng."
          : error.message,
    });
  });
}

router.get("/", getPublicClothingRack);
router.use("/admin", authenticateToken, authorizeRoles("ADMIN"));
router.get("/admin", getAdminClothingRack);
router.post("/admin", parseImages, saveClothingRackItem);
router.put("/admin/:id", parseImages, saveClothingRackItem);
router.patch("/admin/:id/visibility", setClothingRackVisibility);
router.patch("/admin/:id/order", moveClothingRackItem);
router.delete("/admin/:id", deleteClothingRackItem);

export default router;

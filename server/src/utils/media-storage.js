/**
 * [File]: media-storage.js
 * [Khu vực]: Backend Utils
 * [Mô tả]: Lưu ảnh kép (ưu tiên Cloudinary CDN kèm đường dẫn local dự phòng) cho CMS
 * [Hàm / Thành phần chính]: __filename, __dirname, LOCAL_ASSETS_DIR, saveImageDualStorage, ext, uniqueSuffix, localFileName, localFilePath
 */
import path from "path";
import fs from "fs/promises";
import { fileURLToPath } from "url";
import cloudinary from "../config/cloudinary.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const LOCAL_ASSETS_DIR = path.resolve(
  __dirname,
  "../../../client/public/assets"
);

/**
 * Lưu file ảnh đồng bộ cục bộ (client/public/assets) và tải lên Cloudinary.
 * Tự động fallback về đường dẫn cục bộ nếu Cloudinary lỗi, và bỏ qua lỗi ghi đĩa trên Cloud.
 */
export async function saveImageDualStorage(file, { prefix, folder, defaultExt = ".jpg" }) {
  const ext = path.extname(file.originalname || "") || defaultExt;
  const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1000)}`;
  const localFileName = `${prefix}-${uniqueSuffix}${ext}`;
  let localUrl = "";

  try {
    await fs.mkdir(LOCAL_ASSETS_DIR, { recursive: true });
    const localFilePath = path.join(LOCAL_ASSETS_DIR, localFileName);
    await fs.writeFile(localFilePath, file.buffer);
    localUrl = `/assets/${localFileName}`;
  } catch (diskErr) {
    console.warn(`Không thể ghi ảnh cục bộ (${prefix}):`, diskErr.message);
  }

  let publicUrl = localUrl;
  try {
    const uploadResult = await new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder,
          public_id: `${prefix}_${uniqueSuffix}`,
          resource_type: "image",
        },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      uploadStream.end(file.buffer);
    });
    publicUrl = uploadResult.secure_url;
  } catch (cloudErr) {
    console.warn(`Lỗi upload Cloudinary (${prefix}), dùng đường dẫn cục bộ:`, cloudErr.message);
  }

  return {
    url: publicUrl,
    localPath: localUrl || publicUrl,
  };
}

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import cloudinary from "../src/config/cloudinary.js";
import db from "../src/config/database.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PRODUCTS_DIR = path.resolve(
  __dirname,
  "../../client/public/assets/products"
);

// Fallback cho một số ảnh thiếu ảnh main hoặc detail
const FALLBACK_MAP = {
  "sp-9-main.jpg": "sp-9-detail.jpg",
  "sp-24-detail.jpg": "sp-24-main.jpg",
  "sp-38-detail.jpg": "sp-38-main.jpg",
  "sp-45-detail.jpg": "sp-45-main.jpg",
  "sp-46-detail.jpg": "sp-46-main.jpg",
};

async function uploadFile(filePath, fileName) {
  try {
    const result = await cloudinary.uploader.upload(filePath, {
      folder: "eva-fashion/products",
      use_filename: true,
      unique_filename: false,
      overwrite: true,
      resource_type: "image",
    });
    return result.secure_url;
  } catch (error) {
    console.error(`Upload error for ${fileName}:`, error.message);
    return null;
  }
}

async function runBatch(items, limit, fn) {
  const results = [];
  const executing = [];

  for (const item of items) {
    const p = Promise.resolve().then(() => fn(item));
    results.push(p);

    if (limit <= items.length) {
      const e = p.then(() => executing.splice(executing.indexOf(e), 1));
      executing.push(e);
      if (executing.length >= limit) {
        await Promise.race(executing);
      }
    }
  }

  return Promise.all(results);
}

async function main() {
  console.log("=== BẮT ĐẦU ĐỒNG BỘ ẢNH SẢN PHẨM LÊN CLOUDINARY ===");

  if (!fs.existsSync(PRODUCTS_DIR)) {
    console.error("Không tìm thấy thư mục:", PRODUCTS_DIR);
    process.exit(1);
  }

  const files = fs
    .readdirSync(PRODUCTS_DIR)
    .filter((f) => /\.(jpg|jpeg|png|webp|avif)$/i.test(f));

  console.log(`Tìm thấy ${files.length} tệp ảnh trong thư mục ${PRODUCTS_DIR}`);

  // Lưu bản đồ ánh xạ: fileName -> Cloudinary URL
  const urlMap = new Map();

  // Đọc danh sách ảnh hiện có trên DB để biết cần URL nào
  const [dbImages] = await db.query(
    "SELECT ma_anh, ma_sp, url_anh FROM hinh_anh_san_pham"
  );
  console.log(`Tổng số bản ghi hình ảnh trong database: ${dbImages.length}`);

  // Bắt đầu upload các file ảnh trong thư mục
  console.log("\n--- Bắt đầu tải ảnh lên Cloudinary (chạy song song 5 luồng) ---");
  let uploadedCount = 0;

  await runBatch(files, 5, async (file) => {
    const fullPath = path.join(PRODUCTS_DIR, file);
    const url = await uploadFile(fullPath, file);
    if (url) {
      urlMap.set(file, url);
      urlMap.set(`/assets/products/${file}`, url);
      uploadedCount++;
      if (uploadedCount % 10 === 0 || uploadedCount === files.length) {
        console.log(`Đã tải lên: ${uploadedCount}/${files.length} ảnh...`);
      }
    }
  });

  console.log(`\nHoàn thành upload! Đã tải lên ${uploadedCount} ảnh.`);

  // Xử lý các fallback nếu có
  for (const [missingFile, sourceFile] of Object.entries(FALLBACK_MAP)) {
    if (urlMap.has(sourceFile)) {
      const fallbackUrl = urlMap.get(sourceFile);
      urlMap.set(missingFile, fallbackUrl);
      urlMap.set(`/assets/products/${missingFile}`, fallbackUrl);
      console.log(`Ánh xạ fallback: ${missingFile} -> ${fallbackUrl}`);
    }
  }

  // Cập nhật CSDL bảng hinh_anh_san_pham
  console.log("\n--- Cập nhật bảng hinh_anh_san_pham ---");
  let updatedDbImages = 0;
  for (const row of dbImages) {
    const currentUrl = row.url_anh;
    const baseName = path.basename(currentUrl);

    let newUrl = urlMap.get(currentUrl) || urlMap.get(baseName);

    if (newUrl) {
      await db.query(
        "UPDATE hinh_anh_san_pham SET url_anh = ? WHERE ma_anh = ?",
        [newUrl, row.ma_anh]
      );
      updatedDbImages++;
    } else {
      console.warn(`Không tìm thấy URL Cloudinary cho ma_anh ${row.ma_anh}: ${currentUrl}`);
    }
  }
  console.log(`Đã cập nhật ${updatedDbImages}/${dbImages.length} dòng trong hinh_anh_san_pham.`);

  // Cập nhật CSDL bảng san_pham cột url_anh_tach_nen
  console.log("\n--- Cập nhật bảng san_pham (url_anh_tach_nen) ---");
  const [products] = await db.query(
    "SELECT ma_sp, url_anh_tach_nen FROM san_pham WHERE url_anh_tach_nen IS NOT NULL"
  );
  let updatedProducts = 0;
  for (const p of products) {
    const currentUrl = p.url_anh_tach_nen;
    const baseName = path.basename(currentUrl);
    let newUrl = urlMap.get(currentUrl) || urlMap.get(baseName);

    if (newUrl) {
      await db.query(
        "UPDATE san_pham SET url_anh_tach_nen = ? WHERE ma_sp = ?",
        [newUrl, p.ma_sp]
      );
      updatedProducts++;
    }
  }
  console.log(`Đã cập nhật ${updatedProducts}/${products.length} dòng url_anh_tach_nen trong san_pham.`);

  console.log("\n=== TẤT CẢ DỮ LIỆU ĐÃ ĐƯỢC ĐỒNG BỘ THÀNH CÔNG LÊN CLOUDINARY ===");
  process.exit(0);
}

main().catch((e) => {
  console.error("Lỗi đồng bộ:", e);
  process.exit(1);
});

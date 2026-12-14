/**
 * [File]: tryon.service.js
 * [Khu vực]: Backend Service AI
 * [Mô tả]: Xử lý Thử đồ ảo Fal.ai (fashn/tryon/v1.6), kiểm soát quota 3 lượt/ngày user & 1 lượt guest
 * [Hàm / Thành phần chính]: __filename, __dirname, CLIENT_PUBLIC_DIR, SERVER_ROOT_DIR, VALID_CATEGORIES, VALID_PHOTO_TYPES, VALID_MODES, TRYON_TIMEOUT_MS
 */
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { fal } from "@fal-ai/client";
import db from "../config/database.js";
import cloudinary from "../config/cloudinary.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CLIENT_PUBLIC_DIR = path.resolve(__dirname, "../../../client/public");
const SERVER_ROOT_DIR = path.resolve(__dirname, "../..");

const VALID_CATEGORIES = new Set(["auto", "tops", "bottoms", "one-pieces"]);
const VALID_PHOTO_TYPES = new Set(["auto", "flat-lay", "model"]);
const VALID_MODES = new Set(["performance", "balanced", "quality"]);
const TRYON_TIMEOUT_MS = 120000;

function getMimeTypeFromExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

function createUploadableBlob(buffer, mimetype, filename) {
  const type = mimetype || "image/jpeg";
  if (typeof File !== "undefined") {
    return new File([buffer], filename || "image.jpg", { type });
  }
  return new Blob([buffer], { type });
}

function isLocalHostname(hostname) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "0.0.0.0"
  );
}

async function resolveLocalFilePath(urlPathname) {
  const cleanRel = decodeURIComponent(urlPathname).replace(/^\/+/, "");
  const candidates = [
    path.resolve(CLIENT_PUBLIC_DIR, cleanRel),
    path.resolve(SERVER_ROOT_DIR, cleanRel),
  ];

  for (const candidate of candidates) {
    // Ngăn chặn path traversal ra khỏi thư mục cho phép
    const insidePublic = candidate.startsWith(CLIENT_PUBLIC_DIR);
    const insideServer = candidate.startsWith(SERVER_ROOT_DIR);
    if (!insidePublic && !insideServer) continue;

    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile()) {
        return candidate;
      }
    } catch {
      // Thử đường dẫn tiếp theo
    }
  }

  return null;
}

async function ensurePublicGarmentUrl(garmentImageUrl) {
  const trimmed = String(garmentImageUrl || "").trim();
  if (!trimmed) {
    const err = new Error("Thiếu đường dẫn ảnh sản phẩm để thử đồ.");
    err.statusCode = 400;
    throw err;
  }

  if (trimmed.startsWith("data:image/")) {
    return trimmed;
  }

  // Trường hợp URL tương đối (/assets/..., /images/..., /uploads/...)
  if (trimmed.startsWith("/")) {
    const localFile = await resolveLocalFilePath(trimmed);
    if (!localFile) {
      const err = new Error("Không tìm thấy tệp ảnh sản phẩm trên máy chủ.");
      err.statusCode = 400;
      throw err;
    }
    const buffer = await fs.readFile(localFile);
    const mime = getMimeTypeFromExt(localFile);
    const fileObj = createUploadableBlob(buffer, mime, path.basename(localFile));
    return await fal.storage.upload(fileObj);
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    const err = new Error("Đường dẫn ảnh sản phẩm không hợp lệ.");
    err.statusCode = 400;
    throw err;
  }

  // Nếu là ảnh public trên internet (Cloudinary, Unsplash, CDN...) -> dùng trực tiếp
  if (!isLocalHostname(parsedUrl.hostname)) {
    return trimmed;
  }

  // Nếu ảnh sản phẩm đang nằm trên localhost -> đọc từ ổ đĩa hoặc fetch rồi upload lên Fal Storage
  const localFile = await resolveLocalFilePath(parsedUrl.pathname);
  if (localFile) {
    const buffer = await fs.readFile(localFile);
    const mime = getMimeTypeFromExt(localFile);
    const fileObj = createUploadableBlob(buffer, mime, path.basename(localFile));
    return await fal.storage.upload(fileObj);
  }

  const response = await fetch(trimmed);
  if (!response.ok) {
    const err = new Error("Không thể đọc ảnh sản phẩm từ máy chủ cục bộ.");
    err.statusCode = 400;
    throw err;
  }
  const arrayBuffer = await response.arrayBuffer();
  const contentType = response.headers.get("content-type") || getMimeTypeFromExt(parsedUrl.pathname);
  const fileObj = createUploadableBlob(
    Buffer.from(arrayBuffer),
    contentType,
    path.basename(parsedUrl.pathname) || "garment.jpg"
  );
  return await fal.storage.upload(fileObj);
}

function mapFalErrorToVietnamese(error) {
  const status = error?.status || error?.statusCode || error?.body?.status;
  const rawMessage = [
    error?.message,
    error?.body?.detail,
    typeof error?.body?.detail === "object" ? JSON.stringify(error.body.detail) : "",
    error?.body?.message,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (error?.code === "TRYON_TIMEOUT" || rawMessage.includes("timeout") || rawMessage.includes("timed out")) {
    return {
      statusCode: 504,
      message: "Quá thời gian xử lý do máy chủ AI đang bận. Bạn vui lòng thử lại sau vài giây.",
    };
  }

  if (
    status === 402 ||
    status === 403 ||
    rawMessage.includes("exhausted") ||
    rawMessage.includes("balance") ||
    rawMessage.includes("credit") ||
    rawMessage.includes("quota") ||
    rawMessage.includes("payment")
  ) {
    return {
      statusCode: 503,
      message: "Dịch vụ AI thử đồ hiện tạm hết hạn mức (credit). Vui lòng liên hệ quản trị viên.",
    };
  }

  if (
    status === 401 ||
    rawMessage.includes("unauthorized") ||
    rawMessage.includes("invalid api key") ||
    rawMessage.includes("credentials")
  ) {
    return {
      statusCode: 500,
      message: "Cấu hình khóa xác thực Fal.ai (FAL_KEY) không hợp lệ.",
    };
  }

  if (
    status === 422 ||
    rawMessage.includes("pose") ||
    rawMessage.includes("person") ||
    rawMessage.includes("human") ||
    rawMessage.includes("no body") ||
    rawMessage.includes("detect") ||
    rawMessage.includes("segmentation")
  ) {
    return {
      statusCode: 422,
      message:
        "AI không nhận diện rõ dáng người trong ảnh. Hãy chọn ảnh đứng thẳng, đủ sáng và chỉ có 1 người trong khung hình.",
    };
  }

  if (error?.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
    return {
      statusCode: error.statusCode,
      message: error.message,
    };
  }

  return {
    statusCode: 500,
    message: "Không thể xử lý thử đồ ảo lúc này. Bạn vui lòng thử lại với một ảnh khác rõ nét hơn.",
  };
}

function withTimeout(promise, timeoutMs) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error("TRYON_TIMEOUT");
      err.code = "TRYON_TIMEOUT";
      reject(err);
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timer);
  });
}

/**
 * Lấy URL ảnh đại diện (la_anh_chinh = 1) của sản phẩm để dùng cho Thử đồ ảo
 */
export async function getPrimaryProductImageUrl(productId) {
  const numericId = Number(productId);
  if (!Number.isFinite(numericId) || numericId <= 0) return null;

  const [rows] = await db.query(
    `SELECT url_anh
     FROM hinh_anh_san_pham
     WHERE ma_sp = ?
     ORDER BY la_anh_chinh DESC, thu_tu ASC, ma_anh ASC
     LIMIT 1`,
    [numericId]
  );

  return rows[0]?.url_anh || null;
}

/**
 * Xử lý thử quần áo ảo qua Fal.ai model fal-ai/fashn/tryon/v1.6
 */
export async function generateVirtualTryOn({
  userFile,
  userImageUrl,
  garmentImageUrl,
  category,
  garmentPhotoType,
  mode,
}) {
  const apiKey = process.env.FAL_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      "Tính năng thử đồ ảo chưa được cấu hình FAL_KEY ở Backend. Vui lòng thêm FAL_KEY vào file server/.env."
    );
    err.statusCode = 500;
    throw err;
  }

  fal.config({
    credentials: apiKey,
  });

  const normalizedCategory = VALID_CATEGORIES.has(category) ? category : "auto";
  const normalizedPhotoType = VALID_PHOTO_TYPES.has(garmentPhotoType)
    ? garmentPhotoType
    : "auto";
  const normalizedMode = VALID_MODES.has(mode) ? mode : "quality";

  try {
    // 1. Upload ảnh người dùng lên Fal Storage nếu nhận dạng file upload
    let resolvedModelImage = String(userImageUrl || "").trim();
    if (userFile && userFile.buffer) {
      const uploadable = createUploadableBlob(
        userFile.buffer,
        userFile.mimetype,
        userFile.originalname || "user-photo.jpg"
      );
      resolvedModelImage = await withTimeout(fal.storage.upload(uploadable), 30000);
    }

    if (!resolvedModelImage) {
      const err = new Error("Vui lòng tải lên ảnh chân dung hoặc ảnh toàn thân của bạn.");
      err.statusCode = 400;
      throw err;
    }

    // 2. Đảm bảo ảnh trang phục là URL công khai (nếu là localhost thì tự upload qua Fal Storage)
    const resolvedGarmentImage = await withTimeout(
      ensurePublicGarmentUrl(garmentImageUrl),
      30000
    );

    // 3. Gọi model fal-ai/fashn/tryon/v1.6:
    //    - Chỉ bật segmentation_free cho tops (áo) để giữ chi tiết tự nhiên.
    //    - Với bottoms / one-pieces / auto phải tắt segmentation_free để AI xóa sạch váy/quần dài cũ khi thử váy ngắn.
    const useSegmentationFree = normalizedCategory === "tops";
    const result = await withTimeout(
      fal.subscribe("fal-ai/fashn/tryon/v1.6", {
        input: {
          model_image: resolvedModelImage,
          garment_image: resolvedGarmentImage,
          category: normalizedCategory,
          mode: normalizedMode,
          garment_photo_type: normalizedPhotoType,
          segmentation_free: useSegmentationFree,
          output_format: "png",
        },
      }),
      TRYON_TIMEOUT_MS
    );

    const outputImageUrl = result?.data?.images?.[0]?.url;
    if (!outputImageUrl) {
      const err = new Error("AI không trả về được ảnh kết quả. Bạn vui lòng thử lại với ảnh khác.");
      err.statusCode = 502;
      throw err;
    }

    return {
      imageUrl: outputImageUrl,
      modelImageUrl: resolvedModelImage,
      garmentImageUrl: resolvedGarmentImage,
    };
  } catch (error) {
    console.error("[Virtual Try-On Error]:", error?.message || error);
    const mapped = mapFalErrorToVietnamese(error);
    const wrapped = new Error(mapped.message);
    wrapped.statusCode = mapped.statusCode;
    throw wrapped;
  }
}

let tryOnTableEnsured = false;

async function ensureTryOnHistoryTable() {
  if (tryOnTableEnsured) return;

  await db.query(`
    CREATE TABLE IF NOT EXISTS ai_tryon_job (
      ma_job VARCHAR(64) PRIMARY KEY,
      ma_kh BIGINT UNSIGNED NOT NULL,
      ma_sp BIGINT UNSIGNED NOT NULL,
      url_anh_nguoi TEXT NOT NULL,
      url_anh_san_pham TEXT NULL,
      url_anh_ket_qua TEXT NULL,
      trang_thai ENUM('QUEUED','PROCESSING','COMPLETED','FAILED') NOT NULL DEFAULT 'QUEUED',
      thong_bao_loi TEXT NULL,
      thoi_gian_tao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      thoi_gian_hoan_thanh DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_tryon_kh FOREIGN KEY (ma_kh)
        REFERENCES khach_hang(ma_kh) ON UPDATE CASCADE ON DELETE CASCADE,
      CONSTRAINT fk_tryon_sp FOREIGN KEY (ma_sp)
        REFERENCES san_pham(ma_sp) ON UPDATE CASCADE ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);

  // Bổ sung cột url_anh_san_pham nếu bảng cũ được tạo trước khi có cột này
  const [cols] = await db.query(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'ai_tryon_job'
       AND COLUMN_NAME = 'url_anh_san_pham'`
  );

  if (cols.length === 0) {
    await db.query(
      `ALTER TABLE ai_tryon_job
       ADD COLUMN url_anh_san_pham TEXT NULL AFTER url_anh_nguoi`
    );
  }

  tryOnTableEnsured = true;
}

async function ensureCustomerIdForAccount(ma_tk) {
  const [rows] = await db.query(
    `SELECT ma_kh FROM khach_hang WHERE ma_tk = ? LIMIT 1`,
    [ma_tk]
  );

  if (rows.length > 0) {
    return rows[0].ma_kh;
  }

  const [accounts] = await db.query(
    `SELECT email FROM tai_khoan WHERE ma_tk = ? LIMIT 1`,
    [ma_tk]
  );

  if (accounts.length === 0) {
    return null;
  }

  const fallbackName =
    String(accounts[0].email || "Khách hàng").split("@")[0] || "Khách hàng";
  const [inserted] = await db.query(
    `INSERT INTO khach_hang (ma_tk, ho_ten) VALUES (?, ?)`,
    [ma_tk, fallbackName]
  );
  return inserted.insertId;
}

async function persistImageToCloudinary(imageUrl, folder = "eva-fashion/tryon-history") {
  const url = String(imageUrl || "").trim();
  if (!url) return url;

  // Nếu ảnh đã nằm trên Cloudinary rồi thì dùng luôn
  if (url.includes("res.cloudinary.com")) {
    return url;
  }

  const hasCloudinary =
    Boolean(process.env.CLOUDINARY_CLOUD_NAME?.trim()) &&
    Boolean(process.env.CLOUDINARY_API_KEY?.trim()) &&
    Boolean(process.env.CLOUDINARY_API_SECRET?.trim());

  if (!hasCloudinary) {
    return url;
  }

  try {
    const uploaded = await withTimeout(
      cloudinary.uploader.upload(url, {
        folder,
        resource_type: "image",
      }),
      20000
    );
    return uploaded?.secure_url || url;
  } catch (err) {
    console.warn("[Try-On History] Không thể lưu ảnh sang Cloudinary, dùng URL gốc:", err?.message);
    return url;
  }
}

export async function saveTryOnHistory({
  ma_tk,
  productId,
  userImageUrl,
  garmentImageUrl,
  resultImageUrl,
}) {
  const ma_sp = Number(productId);
  if (!ma_tk || !Number.isSafeInteger(ma_sp) || ma_sp <= 0) {
    return null;
  }

  await ensureTryOnHistoryTable();

  const ma_kh = await ensureCustomerIdForAccount(ma_tk);
  if (!ma_kh) return null;

  const [products] = await db.query(
    `SELECT ma_sp FROM san_pham WHERE ma_sp = ? LIMIT 1`,
    [ma_sp]
  );
  if (products.length === 0) return null;

  // Lưu bền vững ảnh kết quả và ảnh người mẫu lên Cloudinary để lịch sử không bị hết hạn link
  const [permanentResultUrl, permanentUserUrl] = await Promise.all([
    persistImageToCloudinary(resultImageUrl, "eva-fashion/tryon-history/results"),
    persistImageToCloudinary(userImageUrl, "eva-fashion/tryon-history/models"),
  ]);

  const ma_job = crypto.randomUUID();

  await db.query(
    `INSERT INTO ai_tryon_job (
       ma_job,
       ma_kh,
       ma_sp,
       url_anh_nguoi,
       url_anh_san_pham,
       url_anh_ket_qua,
       trang_thai,
       thoi_gian_hoan_thanh
     ) VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED', NOW())`,
    [
      ma_job,
      ma_kh,
      ma_sp,
      permanentUserUrl || userImageUrl,
      garmentImageUrl || null,
      permanentResultUrl || resultImageUrl,
    ]
  );

  return {
    ma_job,
    url_anh_ket_qua: permanentResultUrl || resultImageUrl,
  };
}

export async function getTryOnHistoryByAccount(ma_tk) {
  await ensureTryOnHistoryTable();

  const [rows] = await db.query(
    `
      SELECT
        j.ma_job,
        j.ma_sp,
        j.url_anh_nguoi,
        j.url_anh_san_pham,
        j.url_anh_ket_qua,
        j.trang_thai,
        j.thoi_gian_tao,
        j.thoi_gian_hoan_thanh,
        sp.ten_sp,
        sp.gia,
        sp.gia_khuyen_mai,
        sp.trang_thai AS trang_thai_sp,
        (
          SELECT ha.url_anh
          FROM hinh_anh_san_pham ha
          WHERE ha.ma_sp = sp.ma_sp
          ORDER BY ha.la_anh_chinh DESC, ha.thu_tu ASC, ha.ma_anh ASC
          LIMIT 1
        ) AS anh_san_pham
      FROM ai_tryon_job j
      INNER JOIN khach_hang kh
        ON j.ma_kh = kh.ma_kh
      INNER JOIN san_pham sp
        ON j.ma_sp = sp.ma_sp
      WHERE kh.ma_tk = ?
        AND j.trang_thai = 'COMPLETED'
        AND j.url_anh_ket_qua IS NOT NULL
      ORDER BY j.thoi_gian_tao DESC
      LIMIT 60
    `,
    [ma_tk]
  );

  return rows;
}

export async function deleteTryOnHistoryItem(ma_tk, jobId) {
  await ensureTryOnHistoryTable();

  const [result] = await db.query(
    `
      DELETE j
      FROM ai_tryon_job j
      INNER JOIN khach_hang kh ON j.ma_kh = kh.ma_kh
      WHERE j.ma_job = ?
        AND kh.ma_tk = ?
    `,
    [jobId, ma_tk]
  );

  return result.affectedRows > 0;
}

const DAILY_USER_TRYON_LIMIT = 3;
const GUEST_TRYON_LIMIT = 1;
const guestTryOnUsage = new Map();

/**
 * Kiểm tra hạn mức thử đồ AI:
 * - Đã đăng nhập: tối đa 3 lượt/ngày (lưu trong bảng ai_tryon_quota)
 * - Chưa đăng nhập: tối đa 1 lượt miễn phí theo IP
 */
export async function getTryOnQuotaStatus({ ma_tk, clientIp }) {
  if (ma_tk) {
    const ma_kh = await ensureCustomerIdForAccount(ma_tk);
    if (!ma_kh) {
      return { isGuest: false, used: 0, limit: DAILY_USER_TRYON_LIMIT, remaining: DAILY_USER_TRYON_LIMIT };
    }

    const [rows] = await db.query(
      `SELECT so_luot_da_dung
       FROM ai_tryon_quota
       WHERE ma_kh = ? AND ngay = CURDATE()
       LIMIT 1`,
      [ma_kh]
    );
    const used = Number(rows[0]?.so_luot_da_dung || 0);
    return {
      isGuest: false,
      used,
      limit: DAILY_USER_TRYON_LIMIT,
      remaining: Math.max(0, DAILY_USER_TRYON_LIMIT - used),
    };
  }

  const key = String(clientIp || "unknown");
  const used = Number(guestTryOnUsage.get(key) || 0);
  return {
    isGuest: true,
    used,
    limit: GUEST_TRYON_LIMIT,
    remaining: Math.max(0, GUEST_TRYON_LIMIT - used),
  };
}

export async function assertTryOnQuotaAvailable({ ma_tk, clientIp }) {
  const status = await getTryOnQuotaStatus({ ma_tk, clientIp });
  if (status.remaining <= 0) {
    const err = new Error(
      status.isGuest
        ? "Khách chưa đăng nhập chỉ được thử đồ miễn phí 1 lần. Vui lòng đăng nhập để được thử tối đa 3 lần mỗi ngày."
        : "Bạn đã dùng hết 3 lượt thử đồ AI miễn phí trong hôm nay. Vui lòng quay lại vào ngày mai."
    );
    err.statusCode = 429;
    throw err;
  }
  return status;
}

export async function consumeTryOnQuota({ ma_tk, clientIp }) {
  if (ma_tk) {
    const ma_kh = await ensureCustomerIdForAccount(ma_tk);
    if (ma_kh) {
      await db.query(
        `INSERT INTO ai_tryon_quota (ma_kh, ngay, so_luot_da_dung)
         VALUES (?, CURDATE(), 1)
         ON DUPLICATE KEY UPDATE so_luot_da_dung = so_luot_da_dung + 1`,
        [ma_kh]
      );
    }
    return getTryOnQuotaStatus({ ma_tk, clientIp });
  }

  const key = String(clientIp || "unknown");
  const nextUsed = Number(guestTryOnUsage.get(key) || 0) + 1;
  guestTryOnUsage.set(key, nextUsed);
  return {
    isGuest: true,
    used: nextUsed,
    limit: GUEST_TRYON_LIMIT,
    remaining: Math.max(0, GUEST_TRYON_LIMIT - nextUsed),
  };
}

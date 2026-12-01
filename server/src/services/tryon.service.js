import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { fal } from "@fal-ai/client";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CLIENT_PUBLIC_DIR = path.resolve(__dirname, "../../../client/public");
const SERVER_ROOT_DIR = path.resolve(__dirname, "../..");

const VALID_CATEGORIES = new Set(["auto", "tops", "bottoms", "one-pieces"]);
const TRYON_TIMEOUT_MS = 95000;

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
 * Xử lý thử quần áo ảo qua Fal.ai model fal-ai/fashn/tryon/v1.6
 */
export async function generateVirtualTryOn({ userFile, userImageUrl, garmentImageUrl, category }) {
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

    // 3. Gọi model fal-ai/fashn/tryon/v1.6
    const result = await withTimeout(
      fal.subscribe("fal-ai/fashn/tryon/v1.6", {
        input: {
          model_image: resolvedModelImage,
          garment_image: resolvedGarmentImage,
          category: normalizedCategory,
          mode: "balanced",
          garment_photo_type: "auto",
          output_format: "jpeg",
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
    };
  } catch (error) {
    console.error("[Virtual Try-On Error]:", error?.message || error);
    const mapped = mapFalErrorToVietnamese(error);
    const wrapped = new Error(mapped.message);
    wrapped.statusCode = mapped.statusCode;
    throw wrapped;
  }
}

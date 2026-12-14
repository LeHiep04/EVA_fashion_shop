/**
 * [File]: tryOnService.ts
 * [Khu vực]: Service Thử đồ ảo AI
 * [Mô tả]: Gọi API Thử đồ ảo (/api/try-on), kiểm tra quota 3 lượt/ngày, lịch sử và validate ảnh <= 5MB
 * [Hàm / Thành phần chính]: MAX_DIMENSION, ALLOWED_MIME_TYPES, MAX_FILE_SIZE_BYTES, validateTryOnFile, compressImageIfNeeded, objectUrl, img, needsResize
 */
import axios from "axios";
import api from "./api";
import { normalizeVietnamese } from "../utils/text";

export type TryOnCategory = "auto" | "tops" | "bottoms" | "one-pieces";
export type TryOnGarmentPhotoType = "auto" | "flat-lay" | "model";

export interface TryOnQuota {
  isGuest: boolean;
  used: number;
  limit: number;
  remaining: number;
}

export interface TryOnResponse {
  success: boolean;
  imageUrl?: string;
  savedToHistory?: boolean;
  jobId?: string | null;
  quota?: TryOnQuota | null;
  message?: string;
}

export interface TryOnResult {
  imageUrl: string;
  savedToHistory: boolean;
  jobId: string | null;
  quota?: TryOnQuota | null;
}

export interface TryOnHistoryItem {
  ma_job: string;
  ma_sp: number;
  url_anh_nguoi: string;
  url_anh_san_pham: string | null;
  url_anh_ket_qua: string;
  trang_thai: string;
  thoi_gian_tao: string;
  thoi_gian_hoan_thanh: string | null;
  ten_sp: string;
  gia: number | string;
  gia_khuyen_mai: number | string | null;
  trang_thai_sp: string;
  anh_san_pham: string | null;
}

const MAX_DIMENSION = 1500;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

export function validateTryOnFile(file: File): string | null {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return "Chỉ hỗ trợ định dạng ảnh JPG, PNG hoặc WEBP.";
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return "Dung lượng ảnh vượt quá 5MB. Vui lòng chọn ảnh nhẹ hơn.";
  }
  return null;
}

/**
 * Tự động nén và thu nhỏ kích thước ảnh phía client nếu chiều rộng hoặc chiều cao > 1500px
 */
async function compressImageIfNeeded(file: File): Promise<File> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const { naturalWidth: width, naturalHeight: height } = img;
      const needsResize = width > MAX_DIMENSION || height > MAX_DIMENSION;
      const needsCompression = file.size > 1.5 * 1024 * 1024;

      if (!needsResize && !needsCompression) {
        resolve(file);
        return;
      }

      let targetWidth = width;
      let targetHeight = height;

      if (needsResize) {
        const scale = MAX_DIMENSION / Math.max(width, height);
        targetWidth = Math.round(width * scale);
        targetHeight = Math.round(height * scale);
      }

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      const outputMime = file.type === "image/webp" ? "image/webp" : "image/jpeg";
      const ext = outputMime === "image/webp" ? ".webp" : ".jpg";

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, "") || "tryon-photo";
          const compressedFile = new File([blob], `${baseName}${ext}`, {
            type: outputMime,
            lastModified: Date.now(),
          });
          resolve(compressedFile);
        },
        outputMime,
        0.94
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

/**
 * Tự động dự đoán loại trang phục từ tên sản phẩm để khách không phải chọn nhiều
 */
export function inferTryOnCategory(productName: string): TryOnCategory {
  const normalized = normalizeVietnamese(productName);

  if (/(dam|vay lien|vay so mi|vay suong|vay y2k|jumpsuit|set|bo do)/.test(normalized)) {
    return "one-pieces";
  }
  if (/(quan|chan vay|short|jeans|kaki|tay ong)/.test(normalized)) {
    return "bottoms";
  }
  if (/(ao|blazer|vest|khoac|so mi|polo|len|thun|cardigan|croptop)/.test(normalized)) {
    return "tops";
  }
  return "auto";
}

/**
 * Gửi yêu cầu thử đồ ảo tới Backend POST /api/try-on
 */
export async function requestVirtualTryOn(params: {
  userFile: File;
  garmentImageUrl: string;
  category: TryOnCategory;
  garmentPhotoType?: TryOnGarmentPhotoType;
  productId?: number;
}): Promise<TryOnResult> {
  const preparedFile = await compressImageIfNeeded(params.userFile);

  const formData = new FormData();
  formData.append("userImage", preparedFile);
  formData.append("garmentImageUrl", params.garmentImageUrl);
  formData.append("category", params.category || "auto");
  formData.append("garmentPhotoType", params.garmentPhotoType || "auto");
  formData.append("mode", "quality");
  if (params.productId && params.productId > 0) {
    formData.append("productId", String(params.productId));
  }

  try {
    const response = await api.post<TryOnResponse>("/try-on", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
      timeout: 140000,
    });

    if (!response.data.success || !response.data.imageUrl) {
      throw new Error(
        response.data.message || "AI không trả về được ảnh kết quả. Vui lòng thử lại."
      );
    }

    return {
      imageUrl: response.data.imageUrl,
      savedToHistory: Boolean(response.data.savedToHistory),
      jobId: response.data.jobId || null,
      quota: response.data.quota || null,
    };
  } catch (error) {
    if (axios.isAxiosError(error)) {
      if (error.code === "ECONNABORTED") {
        throw new Error(
          "Quá thời gian chờ phản hồi từ máy chủ AI. Bạn vui lòng thử lại sau vài giây.",
          { cause: error }
        );
      }
      const serverMessage = (error.response?.data as { message?: string } | undefined)?.message;
      if (serverMessage) {
        throw new Error(serverMessage, { cause: error });
      }
      if (!error.response) {
        throw new Error(
          "Không thể kết nối tới máy chủ Backend. Vui lòng kiểm tra server.",
          { cause: error }
        );
      }
    }
    if (error instanceof Error) {
      throw error;
    }
    throw new Error("Không thể xử lý thử đồ ảo lúc này. Vui lòng thử lại sau.", {
      cause: error,
    });
  }
}

export async function getTryOnQuota(): Promise<TryOnQuota> {
  const response = await api.get<{ success: boolean; data: TryOnQuota }>("/try-on/quota");
  return response.data.data;
}

export async function getTryOnHistory(): Promise<TryOnHistoryItem[]> {
  const response = await api.get<{
    success: boolean;
    data: TryOnHistoryItem[];
    message?: string;
  }>("/try-on/history");

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể tải lịch sử thử đồ."
    );
  }

  return response.data.data;
}

export async function deleteTryOnHistory(jobId: string): Promise<void> {
  const response = await api.delete<{ success: boolean; message?: string }>(
    `/try-on/history/${encodeURIComponent(jobId)}`
  );

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể xóa mục lịch sử thử đồ."
    );
  }
}

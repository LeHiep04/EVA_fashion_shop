import { isAxiosError } from "axios";
import api from "./api";
import type {
  TryOnHistoryItem,
  TryOnHistoryPage,
  TryOnJob,
  TryOnProduct,
  TryOnQuota,
  TryOnOptions,
} from "../types/tryOn";

export const tryOnVisible = import.meta.env.VITE_TRYON_ENABLED === "true";
const route = "/try-on";
const readOptions = { timeout: 12_000 };
type Envelope<T> = { success: true; data: T };

export const tryOnError = (error: unknown) => {
  if (!isAxiosError<{ code?: string; message?: string }>(error)) return { message: "Không thể hoàn tất thao tác. Vui lòng thử lại.", status: 0 };
  const status = error.response?.status ?? 0;
  const code = error.response?.data?.code;
  const message = error.response?.data?.message ?? (status === 0 ? "Không thể kết nối. Vui lòng kiểm tra mạng." : "Dịch vụ thử đồ chưa sẵn sàng.");
  return { status, code, message };
};

export function createTryOnKey() {
  const time = Date.now().toString(16).padStart(12, "0");
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const random = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${time.slice(0, 8)}-${time.slice(8)}-7${random.slice(0, 3)}-${(8 + (bytes[9] & 3)).toString(16)}${random.slice(3, 6)}-${random.slice(6, 18)}`;
}

export function getTryOnQuota(signal?: AbortSignal) {
  return api.get<Envelope<TryOnQuota>>(`${route}/quota`, { ...readOptions, signal }).then(response => response.data.data);
}

export function submitTryOn(
  product: Pick<TryOnProduct, "id" | "variantId" | "imageId">,
  photo: Blob,
  key: string,
  consentVersion: string,
  signal: AbortSignal,
  options?: TryOnOptions
) {
  const form = new FormData();

  form.append("userImage", photo, "try-on.jpg");
  form.append("productId", product.id);

  if (product.variantId) {
    form.append("variantId", product.variantId);
  }

  if (product.imageId) {
    form.append("productImageId", product.imageId);
  }

  form.append("consentVersion", consentVersion);
  form.append("consentAccepted", "true");

  if (options) {
    form.append("category", options.category);
    form.append("garmentPhotoType", options.garmentPhotoType);
  }

  return api
    .post<Envelope<TryOnJob>>(route, form, {
      headers: { "Idempotency-Key": key },
      timeout: 25_000,
      signal,
    })
    .then(response => response.data.data);
}

export function getTryOnJob(request: { key: string; jobId?: string }, signal: AbortSignal) {
  const endpoint = request.jobId ? encodeURIComponent(request.jobId) : "by-key";
  const headers = request.jobId ? undefined : { "Idempotency-Key": request.key };
  return api.get<Envelope<TryOnJob>>(`${route}/requests/${endpoint}`, { ...readOptions, headers, signal }).then(response => response.data.data);
}

export function getTryOnHistory(cursor: string | null, signal?: AbortSignal) {
  return api.get<Envelope<TryOnHistoryPage>>(`${route}/history`, { ...readOptions, signal, params: { limit: 8, cursor } })
    .then(response => response.data.data);
}

export function getTryOnHistoryItem(id: string, signal?: AbortSignal) {
  return api.get<Envelope<TryOnHistoryItem>>(`${route}/history/${encodeURIComponent(id)}`, { ...readOptions, signal })
    .then(response => response.data.data);
}

export function fetchTryOnImage(id: string, signal?: AbortSignal, download = false) {
  return api.get<Blob>(`${route}/history/${encodeURIComponent(id)}/image`, {
    ...readOptions, signal, responseType: "blob", params: download ? { download: 1 } : undefined,
  }).then(response => response.data);
}

export function deleteTryOnHistory(id: string, signal?: AbortSignal) {
  return api.delete(`${route}/history/${encodeURIComponent(id)}`, { ...readOptions, signal });
}

export async function downloadTryOnImage(id: string, signal?: AbortSignal) {
  const blob = await fetchTryOnImage(id, signal, true);
  if (signal?.aborted) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "eva-thu-do.jpg";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

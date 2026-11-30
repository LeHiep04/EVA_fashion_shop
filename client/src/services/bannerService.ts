import api from "./api";
import type { AdminBanner, Banner, BannerVisibility } from "../types/banner";

const adminPath = "/banners/admin";

async function readBanners<T extends Banner>(path: string, signal?: AbortSignal) {
  const { data } = await api.get<{ success: boolean; data: T[] }>(path, { signal });
  if (!data?.success || !Array.isArray(data.data)) throw new Error("Không thể tải banner.");
  return data.data;
}

export function getBanners(signal?: AbortSignal) {
  return readBanners<Banner>("/banners", signal);
}

export function getAdminBanners(signal?: AbortSignal) {
  return readBanners<AdminBanner>(adminPath, signal);
}

export async function saveBanner(form: FormData, id?: number) {
  if (id === undefined) await api.post(adminPath, form);
  else await api.put(`${adminPath}/${id}`, form);
}

export async function setBannerVisibility(id: number, trang_thai: BannerVisibility) {
  await api.patch(`${adminPath}/${id}/visibility`, { trang_thai });
}

export async function moveBanner(id: number, direction: "up" | "down") {
  await api.patch(`${adminPath}/${id}/order`, { direction });
}

export async function deleteBanner(id: number) {
  await api.delete(`${adminPath}/${id}`);
}

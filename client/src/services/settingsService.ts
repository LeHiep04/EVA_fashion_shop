/**
 * [File]: settingsService.ts
 * [Khu vực]: Service Cài đặt
 * [Mô tả]: Gọi API lấy và cập nhật cài đặt thương hiệu cửa hàng (/api/settings)
 * [Hàm / Thành phần chính]: getPublicStoreSettings, response, getAdminStoreSettings, updateAdminStoreSettings
 */
import api from "./api";

export interface StoreSettings {
  id?: number;
  ten_thuong_hieu: string;
  tagline: string;
  mo_ta: string;
  url_logo: string;
  duong_dan_logo_local?: string;
  email_lien_he: string;
  so_dien_thoai: string;
  dia_chi: string;
  thong_bao_header: string;
  copyright_footer: string;
  ngay_cap_nhat?: string;
}

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  ten_thuong_hieu: "EVA",
  tagline: "Thanh lịch & phong cách",
  mo_ta: "Tôn vinh vẻ đẹp riêng của bạn qua từng phong cách.",
  url_logo: "",
  duong_dan_logo_local: "",
  email_lien_he: "support@eva-fashion.vn",
  so_dien_thoai: "1900 0000",
  dia_chi: "",
  thong_bao_header: "Miễn phí vận chuyển cho đơn hàng từ 500.000đ",
  copyright_footer: "© 2026 EVA. Bảo lưu mọi quyền.",
};

export async function getPublicStoreSettings(): Promise<StoreSettings> {
  const response = await api.get<{ success: boolean; data: StoreSettings }>("/settings");
  return response.data.data;
}

export async function getAdminStoreSettings(): Promise<StoreSettings> {
  const response = await api.get<{ success: boolean; data: StoreSettings }>("/admin/settings");
  return response.data.data;
}

export async function updateAdminStoreSettings(
  formData: FormData
): Promise<{ message: string; data: StoreSettings }> {
  const response = await api.put<{
    success: boolean;
    message: string;
    data: StoreSettings;
  }>("/admin/settings", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return {
    message: response.data.message,
    data: response.data.data,
  };
}

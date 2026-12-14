/**
 * [File]: dashboardService.ts
 * [Khu vực]: Service Dashboard & Banner
 * [Mô tả]: Gọi API thống kê Dashboard (/api/admin/dashboard) và quản lý Banner
 * [Hàm / Thành phần chính]: getDashboardStats, response, getPublicBanners, getAdminBanners, createAdminBanner, updateAdminBanner, toggleAdminBanner, deleteAdminBanner
 */
import api from "./api";

export interface DashboardStats {
  products: {
    total: number;
    active: number;
    outOfStock: number;
  };
  orders: {
    total: number;
    pending: number;
    confirmed: number;
    shipping: number;
    completed: number;
    cancelled: number;
  };
  customers: {
    total: number;
  };
  revenue: {
    total: number;
  };
  monthlyRevenue: {
    thang: string;
    so_don: number;
    doanh_thu: string | number;
  }[];
  recentOrders: {
    ma_dh: number;
    tong_tien: string | number;
    trang_thai: string;
    ngay_dat: string;
    ten_khach_hang: string;
    so_dien_thoai: string | null;
  }[];
  topProducts: {
    ma_sp: number;
    ten_sp: string;
    gia: string | number;
    gia_khuyen_mai: string | number | null;
    hinh_anh: string;
    da_ban: string | number;
  }[];
}

export interface Banner {
  ma_banner: number;
  tieu_de: string;
  mo_ta: string | null;
  eyebrow: string | null;
  url_anh: string;
  duong_dan_local: string | null;
  link_dieu_huong: string;
  nut_bam: string;
  thu_tu: number;
  trang_thai: number;
  ngay_tao?: string;
}

// 1. Lấy dữ liệu Dashboard
export async function getDashboardStats(): Promise<DashboardStats> {
  const response = await api.get<{ success: boolean; data: DashboardStats }>("/admin/dashboard");
  return response.data.data;
}

// 2. Lấy danh sách banner cho trang chủ
export async function getPublicBanners(): Promise<Banner[]> {
  const response = await api.get<{ success: boolean; data: Banner[] }>("/banners");
  return response.data.data;
}

// 3. Lấy tất cả banner cho trang Admin
export async function getAdminBanners(): Promise<Banner[]> {
  const response = await api.get<{ success: boolean; data: Banner[] }>("/admin/banners");
  return response.data.data;
}

// 4. Tạo banner mới
export async function createAdminBanner(formData: FormData): Promise<Banner> {
  const response = await api.post<{ success: boolean; data: Banner }>("/admin/banners", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data.data;
}

// 5. Cập nhật banner
export async function updateAdminBanner(id: number, formData: FormData): Promise<void> {
  await api.put(`/admin/banners/${id}`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

// 6. Bật/Tắt banner
export async function toggleAdminBanner(id: number): Promise<void> {
  await api.patch(`/admin/banners/${id}/toggle`);
}

// 7. Xóa banner
export async function deleteAdminBanner(id: number): Promise<void> {
  await api.delete(`/admin/banners/${id}`);
}

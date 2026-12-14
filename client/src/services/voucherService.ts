/**
 * [File]: voucherService.ts
 * [Khu vực]: Service Khuyến mãi
 * [Mô tả]: Gọi API Flash Sale, áp dụng Voucher (/api/vouchers/apply) và CRUD Voucher Admin
 * [Hàm / Thành phần chính]: getFeaturedFlashSale, response, applyVoucher, serverMessage, getAdminVouchers, createAdminVoucher, updateAdminVoucher, toggleAdminVoucherStatus
 */
import axios from "axios";
import api from "./api";

export interface Voucher {
  ma_voucher: number;
  ma_code: string;
  ten_voucher: string;
  loai_giam: "PERCENT" | "FIXED";
  gia_tri_giam: number | string;
  don_toi_thieu: number | string;
  giam_toi_da: number | string | null;
  so_luong: number;
  da_su_dung: number;
  ngay_bat_dau: string;
  ngay_ket_thuc: string;
  trang_thai: number;
  is_flash_sale: number;
  pham_vi_ap_dung: "ALL" | "CATEGORY" | "PRODUCT";
  ma_dm_ap_dung?: number | null;
  ten_dm?: string | null;
  campaign_status?: "ACTIVE" | "UPCOMING" | "EXPIRED" | "DISABLED";
  remaining_ms?: number;
  upcoming_ms?: number;
}

export interface FlashSaleCampaign extends Voucher {
  is_running: boolean;
  is_upcoming: boolean;
  target_timestamp: number;
}

export interface ApplyVoucherResult {
  ma_voucher: number;
  ma_code: string;
  ten_voucher: string;
  loai_giam: "PERCENT" | "FIXED";
  gia_tri_giam: number;
  tien_giam: number;
  pham_vi_ap_dung?: "ALL" | "CATEGORY" | "PRODUCT";
  ma_dm_ap_dung?: number | null;
  ten_dm?: string | null;
}

export interface CreateVoucherData {
  ma_code: string;
  ten_voucher: string;
  loai_giam: "PERCENT" | "FIXED";
  gia_tri_giam: number;
  don_toi_thieu?: number;
  giam_toi_da?: number | null;
  so_luong?: number;
  ngay_bat_dau: string;
  ngay_ket_thuc: string;
  is_flash_sale?: number;
  trang_thai?: number;
  pham_vi_ap_dung?: "ALL" | "CATEGORY" | "PRODUCT";
  ma_dm_ap_dung?: number | null;
}

// 1. Lấy chiến dịch Flash Sale tiêu biểu (kèm đếm ngược)
export async function getFeaturedFlashSale(): Promise<FlashSaleCampaign | null> {
  const response = await api.get<{
    success: boolean;
    data: FlashSaleCampaign | null;
  }>("/vouchers/flash-sale");
  return response.data.data;
}

// 3. Khách hàng áp dụng mã giảm giá tại Checkout
export async function applyVoucher(
  code: string,
  tam_tinh: number,
  items?: { ma_bien_the: number; so_luong: number }[]
): Promise<ApplyVoucherResult> {
  try {
    const response = await api.post<{
      success: boolean;
      message: string;
      data: ApplyVoucherResult;
    }>("/vouchers/apply", { code, tam_tinh, items });

    if (!response.data.success) {
      throw new Error(response.data.message || "Áp dụng mã thất bại.");
    }

    return response.data.data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const serverMessage = (error.response?.data as { message?: string } | undefined)?.message;
      if (serverMessage) {
        throw new Error(serverMessage, { cause: error });
      }
    }
    throw error;
  }
}

// 4. Admin: Lấy tất cả voucher / chương trình sale
export async function getAdminVouchers(params?: {
  keyword?: string;
  status?: string;
}): Promise<Voucher[]> {
  const response = await api.get<{ success: boolean; data: Voucher[] }>(
    "/vouchers/admin",
    { params }
  );
  return response.data.data;
}

// 5. Admin: Tạo mới voucher / sale
export async function createAdminVoucher(data: CreateVoucherData) {
  const response = await api.post<{
    success: boolean;
    message: string;
    data: { ma_voucher: number };
  }>("/vouchers/admin", data);
  return response.data;
}

// 6. Admin: Cập nhật voucher / sale
export async function updateAdminVoucher(
  id: number,
  data: Partial<CreateVoucherData>
) {
  const response = await api.put<{ success: boolean; message: string }>(
    `/vouchers/admin/${id}`,
    data
  );
  return response.data;
}

// 7. Admin: Bật / Tắt trạng thái
export async function toggleAdminVoucherStatus(id: number) {
  const response = await api.patch<{
    success: boolean;
    message: string;
    data: { trang_thai: number };
  }>(`/vouchers/admin/${id}/status`);
  return response.data;
}

// 8. Admin: Xóa voucher
export async function deleteAdminVoucher(id: number) {
  const response = await api.delete<{ success: boolean; message: string }>(
    `/vouchers/admin/${id}`
  );
  return response.data;
}

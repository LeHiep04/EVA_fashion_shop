/**
 * [File]: order.ts
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module order.ts trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PACKING"
  | "READY_TO_SHIP"
  | "SHIPPING"
  | "COMPLETED"
  | "CANCELLED";

export interface OrderItem {
  ma_bien_the: number;
  ten_san_pham: string;
  sku: string;
  don_gia: number | string;
  so_luong: number;
  thanh_tien: number | string;
  ten_mau: string;
  ten_size: string;
}

export interface Order {
  ma_dh: number;
  ma_kh: number;
  ho_ten: string;
  so_dien_thoai: string | null;
  ngay_dat: string;
  tam_tinh: number | string;
  tien_giam: number | string;
  phi_van_chuyen: number | string;
  tong_tien: number | string;
  trang_thai: OrderStatus;
  ghi_chu: string | null;
  ma_van_don?: string | null;
  ngay_giao_du_kien?: string | null;
  trang_thai_ghn?: string | null;
  nguoi_nhan: string | null;
  sdt_nguoi_nhan: string | null;
  dia_chi_chi_tiet: string | null;
  phuong_xa: string | null;
  quan_huyen: string | null;
  tinh_thanh: string | null;
  phuong_thuc: "COD" | "BANKING" | "MOMO" | "VNPAY" | null;
  trang_thai_thanh_toan: "PENDING" | "PAID" | "FAILED" | "REFUNDED" | null;
  so_loai_san_pham: number;
}

export interface OrderDetail extends Order {
  ma_giao_dich: string | null;
  so_tien: number | string | null;
  thoi_gian_thanh_toan: string | null;
  ghn_tracking?: {
    order_code: string;
    raw_status: string;
    status_name: string;
    current_step: number;
    leadtime: string | null;
    log?: Record<string, unknown>[];
  } | null;
  chi_tiet: OrderItem[];
}

export interface OrderStats {
  tong_don: number;
  cho_xac_nhan: number;
  da_xac_nhan: number;
  dang_dong_goi: number;
  cho_lay_hang?: number;
  dang_giao: number;
  hoan_thanh: number;
  da_huy: number;
}

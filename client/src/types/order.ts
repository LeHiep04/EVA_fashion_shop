
import type { ShippingAddress, ShippingQuote } from "../services/checkoutService";
import type { ShipmentEnvironment } from "./shipment";

export type AdminOrderId = number | string;

export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PACKING"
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
  ma_dh: AdminOrderId;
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

export interface OrderShippingFields {
  nguoi_nhan: string | null;
  sdt_nguoi_nhan: string | null;
  dia_chi_chi_tiet: string | null;
  phuong_xa: string | null;
  quan_huyen: string | null;
  tinh_thanh: string | null;
  shipping_address_snapshot?: Omit<ShippingAddress, "mac_dinh" | "is_standardized" | "latitude" | "longitude"> & {
    latitude: number | string | null;
    longitude: number | string | null;
  } | null;
  shipping_quote_snapshot?: (Omit<ShippingQuote, "customer_fee" | "merchant_subsidy"> & {
    customer_fee?: number;
    merchant_subsidy?: number;
    quoted_at: string;
    pickup: { shop_id: number; district_id?: number; ward_code?: string; ward_id_v2?: number;
      address_version?: 1 | 2; province_id?: number; address_fingerprint?: string };
    environment?: ShipmentEnvironment;
  }) | null;
  estimated_delivery_at?: string | null;
}

export interface OrderDetail extends Order, OrderShippingFields {
  banking?: {
    verified: boolean;
    expires_at: string | null;
    has_review: boolean;
    cancellable: boolean;
  } | null;
  trang_thai_tiep_theo: OrderStatus[];
  ma_giao_dich: string | null;
  so_tien: number | string | null;
  thoi_gian_thanh_toan: string | null;
  chi_tiet: OrderItem[];
}

export interface OrderStatusChange {
  ma_dh: AdminOrderId;
  trang_thai: OrderStatus;
  trang_thai_truoc: OrderStatus;
  trang_thai_tiep_theo: OrderStatus[];
}

export interface OrderStats {
  tong_don: number;
  cho_xac_nhan: number;
  da_xac_nhan: number;
  dang_dong_goi: number;
  dang_giao: number;
  hoan_thanh: number;
  da_huy: number;
}

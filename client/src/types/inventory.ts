/**
 * [File]: inventory.ts
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module inventory.ts trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

export interface InventoryItem {
  ma_bien_the: number;
  ma_sp: number;
  ten_sp: string;
  ma_mau: number;
  ten_mau: string;
  ma_hex: string | null;
  ma_size: number;
  ten_size: string;
  sku: string;
  so_luong_ton: number;
  gia_rieng: number | string | null;
  trang_thai: number;
}

export interface InventoryStats {
  tong_bien_the: number;
  con_hang: number;
  sap_het: number;
  het_hang: number;
  tong_so_luong: number;
}

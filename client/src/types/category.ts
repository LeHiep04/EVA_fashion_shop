/**
 * [File]: category.ts
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module category.ts trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
export interface Category {
  ma_dm: number;
  ten_dm: string;
  mo_ta: string | null;
  trang_thai: number;
  so_san_pham: number;
}

export interface CategoryPayload {
  ten_dm: string;
  mo_ta: string | null;
}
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
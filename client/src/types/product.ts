export interface ProductVariant {
  ma_bien_the: number;
  ma_sp: number;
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

export interface Product {
  ma_sp: number;
  ma_dm?: number;
  ten_sp: string;
  mo_ta: string | null;
  gia: number | string;
  gia_khuyen_mai: number | string | null;
  trang_thai: "NEW" | "ON_SALE" | "OUT_OF_STOCK" | "HIDDEN";
  luot_ban: number;
  hinh_anh?: string | null;
  anh?: string | null;
  image_url?: string | null;

  // Danh sách biến thể của sản phẩm
  variants?: ProductVariant[];
}

export interface ProductListResponse {
  success: boolean;
  total: number;
  data: Product[];
}

export interface ProductDetailResponse {
  success: boolean;
  data: Product;
}

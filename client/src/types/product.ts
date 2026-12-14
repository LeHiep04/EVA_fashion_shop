/**
 * [File]: product.ts
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module product.ts trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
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

export interface ProductImage {
  ma_anh: number;
  ma_sp: number;
  url_anh: string;
  la_anh_chinh: number;
  thu_tu: number;
}

export interface ProductSizeGuide {
  ma_bang_size?: number;
  ma_sp?: number;
  ma_size: number;
  ten_size: string;
  chieu_cao_min: number | string | null;
  chieu_cao_max: number | string | null;
  can_nang_min: number | string | null;
  can_nang_max: number | string | null;
  vong_nguc: number | string | null;
  vong_eo: number | string | null;
  ghi_chu: string | null;
}

export interface Product {
  ma_sp: number;
  ma_dm?: number;
  ten_dm?: string | null;
  ten_sp: string;
  mo_ta: string | null;
  huong_dan_bao_quan?: string | null;
  gia: number | string;
  gia_khuyen_mai: number | string | null;
  trang_thai: "NEW" | "ON_SALE" | "OUT_OF_STOCK" | "HIDDEN";
  luot_ban: number;
  hinh_anh?: string | null;
  anh?: string | null;
  image_url?: string | null;

  // Danh sách biến thể, hình ảnh & bảng size của sản phẩm
  variants?: ProductVariant[];
  images?: ProductImage[];
  sizeGuides?: ProductSizeGuide[];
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

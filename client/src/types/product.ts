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
  url_anh: string;
  la_anh_chinh: number;
  thu_tu: number;
}

export interface SaleCampaign {
  ma_voucher: number;
  ma_code: string;
  ten_voucher: string;
  loai_giam: "PERCENT" | "FIXED";
  gia_tri_giam: number;
}

export interface ProductSizeGuide {
  ma_size: number;
  ten_size: string;
  chieu_cao_min: number | string | null;
  chieu_cao_max: number | string | null;
  can_nang_min: number | string | null;
  can_nang_max: number | string | null;
  vong_nguc: number | string | null;
  vong_eo: number | string | null;
  ghi_chu: string | null;
  available?: number | boolean;
}

export interface Product {
  huong_dan_bao_quan?: string | null;
  sizeGuides?: ProductSizeGuide[];
  ma_sp: number;
  ma_dm?: number;
  ten_dm?: string | null;
  ma_phong_cach?: number | null;
  ten_sp: string;
  mo_ta: string | null;
  gia: number | string;
  gia_khuyen_mai: number | string | null;
  sale_campaign?: SaleCampaign | null;
  trang_thai: "NEW" | "ON_SALE" | "OUT_OF_STOCK" | "HIDDEN";
  luot_ban: number;
  hinh_anh?: string | null;
  anh?: string | null;
  image_url?: string | null;
  images?: ProductImage[];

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

/**
 * [File]: types.ts
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module types.ts trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
export interface ProductFormModalProps {
  onClose: () => void;
  onSuccess: () => void;
  productId?: number;
}

export interface ProductVariant {
  ma_bien_the?: number;
  ma_mau: string;
  ma_size: string;
  sku: string;
  so_luong_ton: number;
  gia_rieng: string;
}

export interface MainImageTarget {
  type: "existing" | "url" | "file";
  id?: number;
  url?: string;
  file?: File;
}

export const initialVariant: ProductVariant = {
  ma_mau: "",
  ma_size: "",
  sku: "",
  so_luong_ton: 0,
  gia_rieng: "",
};

export interface ProductFormModalProps {
  onClose: () => void;
  onSuccess: () => void;
  productId?: number;
}

export interface ProductVariant {
  ma_bien_the?: number | string;
  ma_mau: string;
  ma_size: string;
  sku: string;
  so_luong_ton: number;
  original_stock?: number;
  stock_version?: string;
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

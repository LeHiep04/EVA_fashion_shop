
export interface InventoryItem {
  ma_bien_the: number | string;
  ma_sp: number;
  ten_sp: string;
  ma_mau: number;
  ten_mau: string;
  ma_hex: string | null;
  ma_size: number;
  ten_size: string;
  sku: string;
  so_luong_ton: number;
  stock_version: string;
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

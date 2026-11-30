import type { Product } from "./product";

export const MAX_CLOTHING_RACK_ORDER = 4_294_967_295;

export type ClothingRackVisibility = "VISIBLE" | "HIDDEN";
export type ClothingRackDirection = "up" | "down";

type RackProduct = Pick<Product, "ma_sp" | "ten_sp" | "gia" | "gia_khuyen_mai" | "trang_thai">;

export interface ClothingRackItem {
  id: number;
  ma_sp: number;
  ten_hien_thi: string;
  nhan_mo_ta: string;
  front_image_url: string;
  side_image_url: string;
  thu_tu: number;
  trang_thai: ClothingRackVisibility;
  created_at: string;
  updated_at: string;
  product: RackProduct | null;
}

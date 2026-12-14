/**
 * [File]: clothingRackService.ts
 * [Khu vực]: Service CMS
 * [Mô tả]: Gọi API lấy và quản trị Giá treo đồ trang chủ (/api/clothing-rack)
 * [Hàm / Thành phần chính]: getPublicClothingRack, response, getAdminClothingRack, createClothingRackItem, updateClothingRackItem, toggleClothingRackItem, reorderClothingRackItems, deleteClothingRackItem
 */
import api from "./api";

export interface ClothingRackItem {
  ma_item: number;
  ma_sp: number | null;
  ten_hien_thi: string;
  nhan_hien_thi: string;
  anh_truoc: string;
  anh_nghieng: string;
  thu_tu: number;
  trang_thai: number;
  ten_san_pham?: string | null;
  gia?: number | string | null;
  gia_khuyen_mai?: number | string | null;
  trang_thai_san_pham?: string | null;
}

export async function getPublicClothingRack(): Promise<ClothingRackItem[]> {
  const response = await api.get<{ success: boolean; data: ClothingRackItem[] }>(
    "/clothing-rack"
  );
  return response.data.data;
}

export async function getAdminClothingRack(): Promise<ClothingRackItem[]> {
  const response = await api.get<{ success: boolean; data: ClothingRackItem[] }>(
    "/admin/clothing-rack"
  );
  return response.data.data;
}

export async function createClothingRackItem(formData: FormData): Promise<void> {
  await api.post("/admin/clothing-rack", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export async function updateClothingRackItem(id: number, formData: FormData): Promise<void> {
  await api.put(`/admin/clothing-rack/${id}`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export async function toggleClothingRackItem(id: number): Promise<string> {
  const response = await api.patch<{ success: boolean; message: string }>(
    `/admin/clothing-rack/${id}/toggle`
  );
  return response.data.message;
}

export async function reorderClothingRackItems(orderedIds: number[]): Promise<string> {
  const response = await api.patch<{ success: boolean; message: string }>(
    "/admin/clothing-rack/reorder",
    { orderedIds }
  );
  return response.data.message;
}

export async function deleteClothingRackItem(id: number): Promise<void> {
  await api.delete(`/admin/clothing-rack/${id}`);
}

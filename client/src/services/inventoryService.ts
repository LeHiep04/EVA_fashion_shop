/**
 * [File]: inventoryService.ts
 * [Khu vực]: Service Tồn kho
 * [Mô tả]: Gọi API xem thống kê và cập nhật số lượng tồn kho biến thể (/api/inventory)
 * [Hàm / Thành phần chính]: getInventory, response, getInventoryStats, updateInventory
 */
import api from "./api";
import type { InventoryItem, InventoryStats } from "../types/inventory";

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export const getInventory = async (
  keyword = "",
  status = "ALL"
): Promise<InventoryItem[]> => {
  const response = await api.get<ApiResponse<InventoryItem[]>>(
    "/inventory",
    {
      params: { keyword, status },
    }
  );

  return response.data.data;
};

export const getInventoryStats = async (): Promise<InventoryStats> => {
  const response = await api.get<ApiResponse<InventoryStats>>(
    "/inventory/stats"
  );

  return response.data.data;
};

export const updateInventory = async (
  id: number,
  so_luong_ton: number
): Promise<void> => {
  const response = await api.patch<ApiResponse<null>>(
    `/inventory/${id}`,
    { so_luong_ton }
  );

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Cập nhật tồn kho thất bại."
    );
  }
};
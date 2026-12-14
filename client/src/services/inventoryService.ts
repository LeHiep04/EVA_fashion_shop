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
  id: number | string,
  so_luong_ton: number,
  stock_version: string,
): Promise<void> => {
  const response = await api.patch<ApiResponse<null>>(
    `/inventory/${id}`,
    { so_luong_ton, stock_version }
  );

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Cập nhật tồn kho thất bại."
    );
  }
};

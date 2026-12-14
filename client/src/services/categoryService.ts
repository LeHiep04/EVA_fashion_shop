/**
 * [File]: categoryService.ts
 * [Khu vực]: Service Danh mục
 * [Mô tả]: Gọi API lấy và quản lý danh mục sản phẩm (/api/categories)
 * [Hàm / Thành phần chính]: getCategories, response, getActiveCategories, categories, createCategory, updateCategory, deleteCategory, serverMsg
 */

import axios from "axios";
import api from "./api";
import type { Category, CategoryPayload } from "../types/category";

interface CategoryResponse {
  success: boolean;
  data: Category[];
  message?: string;
}

interface SingleCategoryResponse {
  success: boolean;
  data: Category;
  message?: string;
}

export async function getCategories(
  keyword = ""
): Promise<Category[]> {
  const response = await api.get<CategoryResponse>("/categories", {
    params: keyword ? { keyword } : {},
  });

  if (!response.data.success) {
    throw new Error("Không thể tải danh sách danh mục.");
  }

  return response.data.data;
}

export async function getActiveCategories(): Promise<Category[]> {
  const categories = await getCategories();
  return [...categories].sort((a, b) => a.ma_dm - b.ma_dm);
}

export async function createCategory(
  payload: CategoryPayload
) {
  const response = await api.post<SingleCategoryResponse>(
    "/categories",
    payload
  );

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể thêm danh mục."
    );
  }

  return response.data;
}

export async function updateCategory(
  id: number,
  payload: CategoryPayload
) {
  const response = await api.put(`/categories/${id}`, payload);

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể cập nhật danh mục."
    );
  }

  return response.data;
}

export async function deleteCategory(id: number) {
  try {
    const response = await api.delete(`/categories/${id}`);

    if (!response.data.success) {
      throw new Error(
        response.data.message || "Không thể xóa danh mục."
      );
    }

    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const serverMsg = (error.response?.data as { message?: string } | undefined)?.message;
      if (serverMsg) {
        throw new Error(serverMsg, { cause: error });
      }
    }
    throw error;
  }
}

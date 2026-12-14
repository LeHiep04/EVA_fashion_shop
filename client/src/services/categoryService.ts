
import api, { publicApi } from "./api";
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
  keyword = "",
  signal?: AbortSignal
): Promise<Category[]> {
  const response = await publicApi.get<CategoryResponse>("/categories", {
    params: keyword ? { keyword } : {},
    signal,
  });

  if (!response.data.success) {
    throw new Error("Không thể tải danh sách danh mục.");
  }

  return response.data.data;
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

export async function hideCategory(id: number) {
  const response = await api.patch(`/categories/${id}/hide`);

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể ẩn danh mục."
    );
  }

  return response.data;
}

export async function restoreCategory(id: number) {
  const response = await api.patch(`/categories/${id}/restore`);

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể khôi phục danh mục."
    );
  }

  return response.data;
}

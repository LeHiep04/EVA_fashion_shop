/**
 * [File]: productService.ts
 * [Khu vực]: Service Sản phẩm
 * [Mô tả]: Gọi API sản phẩm công khai/admin, biến thể, bảng size, thêm nhanh thuộc tính và format giá
 * [Hàm / Thành phần chính]: getProducts, response, getAdminProducts, getProductById, getProductPrice, formatPrice, resolveProductImageUrl, apiBaseUrl
 */

import api from "./api";
import type {
  Product,
  ProductListResponse,
  ProductDetailResponse,
} from "../types/product";

export async function getProducts(): Promise<Product[]> {
  const response = await api.get<ProductListResponse>("/products");

  if (!response.data.success) {
    throw new Error("Không thể tải danh sách sản phẩm.");
  }

  return response.data.data;
}
export async function getAdminProducts(): Promise<Product[]> {
  const response = await api.get<ProductListResponse>("/products/admin");

  if (!response.data.success) {
    throw new Error("Không thể tải danh sách sản phẩm.");
  }

  return response.data.data;
}

export async function getProductById(id: number): Promise<Product> {
  const response = await api.get<ProductDetailResponse>(`/products/${id}`);

  if (!response.data.success) {
    throw new Error("Không thể tải thông tin sản phẩm.");
  }

  return response.data.data;
}

export function getProductPrice(product: Product): number {
  return Number(
    product.gia_khuyen_mai ?? product.gia
  );
}

export function formatPrice(price: number | string): string {
  return Number(price).toLocaleString("vi-VN") + "đ";
}

export function resolveProductImageUrl(image: string): string {
  if (image.startsWith("http")) {
    return image;
  }

  if (image.startsWith("/assets/")) {
    return image;
  }

  const apiBaseUrl =
    import.meta.env.VITE_API_URL || "http://localhost:3000/api";
  const backendOrigin = apiBaseUrl.replace(/\/api\/?$/, "");
  return `${backendOrigin}${image.startsWith("/") ? "" : "/"}${image}`;
}

export function getProductImage(product: Product): string {
  const image =
    product.hinh_anh ||
    product.anh ||
    product.image_url;

  if (image) {
    return resolveProductImageUrl(image);
  }

  
  const fallbackImages: Record<number, string> = {
    1: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=700",
    2: "https://images.unsplash.com/photo-1598033129183-c4f50c736f10?w=700",
    3: "https://images.unsplash.com/photo-1517438476312-10d79c077509?w=700",
    4: "https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=700",
  };

  return (
    fallbackImages[product.ma_sp] ||
    "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=700"
  );
}
export interface ProductOptions {
  categories: {
    ma_dm: number;
    ten_dm: string;
  }[];

  brands: {
    ma_thuong_hieu: number;
    ten_thuong_hieu: string;
  }[];

  materials: {
    ma_chat_lieu: number;
    ten_chat_lieu: string;
  }[];

  styles: {
    ma_phong_cach: number;
    ten_phong_cach: string;
  }[];

  colors: {
    ma_mau: number;
    ten_mau: string;
    ma_hex: string | null;
  }[];

  sizes: {
    ma_size: number;
    ten_size: string;
  }[];
}

export async function getProductOptions(): Promise<ProductOptions> {
  const response = await api.get("/products/options");

  if (!response.data.success) {
    throw new Error("Không thể lấy dữ liệu danh mục sản phẩm.");
  }

  return response.data.data;
}
export async function createProduct(formData: FormData) {
  const response = await api.post("/products", formData);

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể thêm sản phẩm."
    );
  }

  return response.data.data;
}
export async function quickCreateOption(type: "category" | "brand" | "material" | "style", name: string) {
  const response = await api.post("/products/quick-option", { type, name });
  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tạo mới thuộc tính.");
  }
  return response.data.data;
}

export interface AdminProductVariant {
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

export interface AdminProductImage {
  ma_anh: number;
  ma_sp: number;
  url_anh: string;
  la_anh_chinh: number;
  thu_tu: number;
}


export interface AdminProductSizeGuide {
  ma_bang_size?: number;
  ma_sp?: number;
  ma_size: number;
  ten_size: string;
  chieu_cao_min: number | string | null;
  chieu_cao_max: number | string | null;
  can_nang_min: number | string | null;
  can_nang_max: number | string | null;
  vong_nguc: number | string | null;
  vong_eo: number | string | null;
  ghi_chu: string | null;
}

export interface AdminProductDetail extends Product {
  ma_dm: number;
  ma_thuong_hieu: number | null;
  ma_chat_lieu: number | null;
  ma_phong_cach: number | null;
  slug: string;
  mo_ta: string | null;
  huong_dan_bao_quan: string | null;
  gia: number | string;
  gia_khuyen_mai: number | string | null;
  trang_thai: "NEW" | "ON_SALE" | "OUT_OF_STOCK" | "HIDDEN";
  variants: AdminProductVariant[];
  images: AdminProductImage[];
  sizeGuides: AdminProductSizeGuide[];
}

export async function getAdminProductById(
  id: number
): Promise<AdminProductDetail> {
  const response = await api.get(`/products/admin/${id}`);

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể tải chi tiết sản phẩm."
    );
  }

  return response.data.data as AdminProductDetail;
}
export async function updateProduct(
  id: number,
  formData: FormData
) {
  const response = await api.put(`/products/${id}`, formData);

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể cập nhật sản phẩm."
    );
  }

  return response.data;
}
export async function deleteProduct(id: number) {
  const response = await api.delete(`/products/${id}`);

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể xóa sản phẩm."
    );
  }

  return response.data;
}
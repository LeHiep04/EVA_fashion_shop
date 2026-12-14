import api, { publicApi } from "./api";
import type {
  Product,
  ProductVariant,
  ProductListResponse,
  ProductDetailResponse,
} from "../types/product";

export async function getProducts(
  signal?: AbortSignal
): Promise<Product[]> {
  const response = await publicApi.get<ProductListResponse>(
    "/products",
    { signal }
  );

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

export async function getProductById(
  id: number,
  signal?: AbortSignal
): Promise<Product> {
  const response = await publicApi.get<ProductDetailResponse>(
    `/products/${id}`,
    { signal }
  );

  if (!response.data.success) {
    throw new Error("Không thể tải thông tin sản phẩm.");
  }

  return response.data.data;
}

export function getProductPrice(
  product: Pick<Product, "gia" | "gia_khuyen_mai">,
  variant?: Pick<ProductVariant, "gia_rieng">,
): number {
  return Number(
    variant?.gia_rieng ?? product.gia_khuyen_mai ?? product.gia
  );
}

export function formatPrice(price: number | string): string {
  return Number(price).toLocaleString("vi-VN") + "đ";
}

export function resolveProductImageUrl(image: string): string | null {
  const path = image.trim();
  if (!path) return null;

  try {
    const apiUrl = new URL(api.defaults.baseURL || "/", window.location.origin);
    const url = new URL(path, apiUrl.origin);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

export function getProductImage(product: Product): string {
  const path = product.hinh_anh || product.anh || product.image_url;
  const image = path ? resolveProductImageUrl(path) : null;
  if (image) return image;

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

export async function getProductOptions(
  signal?: AbortSignal
): Promise<ProductOptions> {
  const response = await publicApi.get(
    "/products/options",
    { signal }
  );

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
export interface AdminProductVariant {
  ma_bien_the: number | string;
  ma_sp: number;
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

export interface AdminProductDetail extends Omit<Product, "variants"> {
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
export async function hideProduct(id: number) {
  const response = await api.delete(`/products/${id}`);

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể ẩn sản phẩm."
    );
  }

  return response.data;
}
export async function restoreProduct(id: number) {
  const response = await api.patch(`/products/${id}/restore`);

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể khôi phục sản phẩm."
    );
  }

  return response.data;
}
export type QuickOptionType =
  | "category"
  | "brand"
  | "material"
  | "style";

export interface QuickOptionResult {
  ma_dm?: number;
  ten_dm?: string;

  ma_thuong_hieu?: number;
  ten_thuong_hieu?: string;

  ma_chat_lieu?: number;
  ten_chat_lieu?: string;

  ma_phong_cach?: number;
  ten_phong_cach?: string;
}

export async function quickCreateOption(
  type: QuickOptionType,
  name: string
): Promise<QuickOptionResult> {
  const response = await api.post<{
    success: boolean;
    message?: string;
    data: QuickOptionResult;
  }>("/products/quick-option", {
    type,
    name,
  });

  if (!response.data.success) {
    throw new Error(
      response.data.message || "Không thể tạo mới thuộc tính."
    );
  }

  return response.data.data;
}

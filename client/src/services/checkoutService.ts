
import axios from "axios";
import api from "./api";
import type { CartPricing } from "./voucherService";

export interface ShippingAddress {
  ma_dia_chi: number;
  nguoi_nhan: string;
  so_dien_thoai: string;
  dia_chi_chi_tiet: string;
  phuong_xa: string;
  quan_huyen: string;
  tinh_thanh: string;
  mac_dinh: number;
}

export interface CheckoutItem {
  ma_bien_the: number;
  so_luong: number;
}

export interface CreateOrderData {
  ma_dia_chi: number;
  ghi_chu?: string;
  items: CheckoutItem[];
  ma_voucher?: number | null;
  expected_pricing: Pick<CartPricing, "tam_tinh" | "tien_giam" | "phi_van_chuyen" | "tong_tien">
    & { chi_tiet: Array<CheckoutItem & { don_gia: number; ma_flash_sale: number | null }> };
}

export interface CreatedOrder {
  ma_dh: number;
  tong_tien: number;
  trang_thai: string;
}

export async function getMyAddresses() {
  const response = await api.get<{
    success: boolean;
    data: ShippingAddress[];
    message?: string;
  }>("/checkout/addresses");

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể lấy địa chỉ giao hàng.");
  }

  return response.data.data;
}

export async function createCheckoutOrder(data: CreateOrderData) {
  const response = await api.post<{
    success: boolean;
    message: string;
    data: CreatedOrder;
  }>("/checkout", data);

  if (!response.data.success) {
    throw new Error(response.data.message || "Đặt hàng thất bại.");
  }

  return response.data.data;
}

export function getUpdatedCheckoutPricing(error: unknown) {
  if (axios.isAxiosError<{ pricing?: CartPricing; message?: string }>(error) && error.response?.status === 409) {
    const { pricing, message } = error.response.data;
    if (pricing) return { pricing, message };
  }
}

export type AddressFormData = Omit<ShippingAddress, "ma_dia_chi" | "mac_dinh"> & {
  mac_dinh: boolean;
};

export async function addAddress(data: AddressFormData) {
  const response = await api.post("/checkout/addresses", data);

  if (!response.data.success) {
    throw new Error(response.data.message || "Thêm địa chỉ thất bại.");
  }

  return response.data.data;
}

export async function updateAddress(
  id: number,
  data: AddressFormData
) {
  const response = await api.put(`/checkout/addresses/${id}`, data);

  if (!response.data.success) {
    throw new Error(response.data.message || "Cập nhật địa chỉ thất bại.");
  }

  return response.data.data;
}

export async function deleteAddress(id: number) {
  const response = await api.delete(`/checkout/addresses/${id}`);

  if (!response.data.success) {
    throw new Error(response.data.message || "Xóa địa chỉ thất bại.");
  }

  return response.data;
}

export async function setDefaultAddress(id: number) {
  const response = await api.patch(`/checkout/addresses/${id}/default`);

  if (!response.data.success) {
    throw new Error(response.data.message || "Đặt địa chỉ mặc định thất bại.");
  }

  return response.data;
}

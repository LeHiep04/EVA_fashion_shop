/**
 * [File]: checkoutService.ts
 * [Khu vực]: Service Đặt hàng & Địa chỉ
 * [Mô tả]: Gọi API sổ địa chỉ (/api/checkout/addresses), đặt hàng (/api/checkout) và kiểm tra trạng thái SePay
 * [Hàm / Thành phần chính]: getOrderPaymentStatus, response, getMyAddresses, createCheckoutOrder, serverMessage, addAddress, updateAddress, deleteAddress
 */

import axios from "axios";
import api from "./api";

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

export type PaymentMethod = "COD" | "BANKING";

export interface SepayPaymentInfo {
  configured: boolean;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  transferContent: string;
  qrUrl: string;
}

export interface CreateOrderData {
  ma_dia_chi: number;
  ghi_chu?: string;
  items: CheckoutItem[];
  ma_voucher?: number;
  phuong_thuc?: PaymentMethod;
}

export interface CreatedOrder {
  ma_dh: number;
  tong_tien: number;
  tam_tinh?: number;
  tien_giam?: number;
  phi_van_chuyen?: number;
  trang_thai: string;
  phuong_thuc?: PaymentMethod;
  trang_thai_thanh_toan?: "PENDING" | "PAID" | "FAILED" | "REFUNDED";
  ma_giao_dich?: string | null;
  thoi_gian_thanh_toan?: string | null;
  sepay?: SepayPaymentInfo | null;
  ma_van_don?: string | null;
  ngay_giao_du_kien?: string | null;
}

export async function getOrderPaymentStatus(orderId: number): Promise<CreatedOrder> {
  const response = await api.get<{
    success: boolean;
    data: CreatedOrder;
    message?: string;
  }>(`/payment/orders/${orderId}/status`);

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể kiểm tra trạng thái thanh toán.");
  }

  return response.data.data;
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
  try {
    const response = await api.post<{
      success: boolean;
      message: string;
      data: CreatedOrder;
    }>("/checkout", data);

    if (!response.data.success) {
      throw new Error(response.data.message || "Đặt hàng thất bại.");
    }

    return response.data.data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const serverMessage = (error.response?.data as { message?: string } | undefined)?.message;
      if (serverMessage) {
        throw new Error(serverMessage, { cause: error });
      }
    }
    throw error;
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

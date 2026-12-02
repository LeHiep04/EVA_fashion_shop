
import axios from "axios";
import api from "./api";
import type { CartPricing } from "./voucherService";

export type AddressVersion = 1 | 2;

export interface MapCoordinates {
  latitude: number;
  longitude: number;
}

interface AddressContact {
  nguoi_nhan: string;
  so_dien_thoai: string;
  dia_chi_chi_tiet: string;
}

interface AddressLocation {
  phuong_xa: string;
  quan_huyen: string | null;
  tinh_thanh: string;
}

interface GhnAddressCodes {
  ghn_address_version: AddressVersion | null;
  ghn_province_id: number | null;
  ghn_district_id: number | null;
  ghn_ward_code: string | null;
  ghn_ward_id_v2: number | null;
}

export interface ShippingAddress extends AddressContact, AddressLocation, GhnAddressCodes {
  ma_dia_chi: number;
  mac_dinh: number;
  latitude: number | null;
  longitude: number | null;
  is_standardized: boolean;
}

export interface AddressCapabilities {
  schema_ready: boolean;
  catalog_configured: boolean;
  require_standardized: boolean;
}

export interface AddressBook {
  data: ShippingAddress[];
  capabilities: AddressCapabilities;
}

export const legacyAddressCapabilities: AddressCapabilities = {
  schema_ready: false,
  catalog_configured: false,
  require_standardized: false,
};

export function formatShippingAddress(address: Record<keyof AddressLocation | "dia_chi_chi_tiet", string | null>) {
  return [address.dia_chi_chi_tiet, address.phuong_xa, address.quan_huyen, address.tinh_thanh]
    .filter(Boolean).join(", ");
}

export function getAddressError(error: unknown, fallback: string) {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || fallback;
  }
  return error instanceof Error ? error.message : fallback;
}

export function addressUpdateRequired(error: unknown) {
  return axios.isAxiosError<{ code?: string }>(error)
    && error.response?.data?.code === "ADDRESS_UPDATE_REQUIRED";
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

export async function getMyAddresses(signal?: AbortSignal): Promise<AddressBook> {
  const response = await api.get<{
    success: boolean;
    data: ShippingAddress[];
    capabilities?: AddressCapabilities;
    message?: string;
  }>("/checkout/addresses", { signal });

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể lấy địa chỉ giao hàng.");
  }

  return {
    data: response.data.data,
    capabilities: response.data.capabilities ?? legacyAddressCapabilities,
  };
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

export type AddressFormData = AddressContact & Partial<AddressLocation & GhnAddressCodes> & {
  mac_dinh?: boolean;
  latitude?: number | null;
  longitude?: number | null;
};

interface AddressSaveResponse {
  success: boolean;
  message?: string;
  data: { ma_dia_chi: number };
}

export async function addAddress(data: AddressFormData) {
  const response = await api.post<AddressSaveResponse>("/checkout/addresses", data);

  if (!response.data.success) {
    throw new Error(response.data.message || "Thêm địa chỉ thất bại.");
  }

  return response.data.data;
}

export async function updateAddress(
  id: number,
  data: AddressFormData
) {
  const response = await api.put<AddressSaveResponse>(`/checkout/addresses/${id}`, data);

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

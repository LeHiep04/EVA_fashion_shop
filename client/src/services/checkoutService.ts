
import axios from "axios";
import api from "./api";
import type { CartPricing } from "./voucherService";
import { hasShippingFees, type ShippingFees } from "../utils/shippingPolicy";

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
  shipping_checkout_enabled?: boolean;
  shipping_checkout_ready?: boolean;
}

export interface AddressBook {
  data: ShippingAddress[];
  capabilities: AddressCapabilities;
}

export const legacyAddressCapabilities: AddressCapabilities = {
  schema_ready: false,
  catalog_configured: false,
  require_standardized: false,
  shipping_checkout_enabled: false,
  shipping_checkout_ready: false,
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

export interface ShippingQuoteRequest {
  ma_dia_chi: number;
  ma_voucher: number | null;
  items: CheckoutItem[];
}

export interface ShippingQuote extends ShippingFees {
  quote_id: string;
  provider: "GHN";
  service_id: number;
  service_type_id: number;
  parcel: {
    quantity: number;
    weight: number;
    length: number;
    width: number;
    height: number;
    insurance_value: number;
  };
  estimated_delivery_at: string | null;
  estimated_delivery_from: string | null;
  estimated_delivery_to: string | null;
  expires_at: string;
}

export interface ShippingQuoteData {
  pricing: CartPricing;
  shipping_quote: ShippingQuote;
}

export async function getCheckoutShippingQuote(request: ShippingQuoteRequest, signal: AbortSignal) {
  const { data } = await api.post<{ success: boolean; data: ShippingQuoteData; message?: string }>(
    "/checkout/quote", request, { signal },
  );
  const quote = data.data?.shipping_quote;
  const pricing = data.data?.pricing;
  if (!data.success || !quote?.quote_id || quote.provider !== "GHN" || !pricing
      || !hasShippingFees(quote) || pricing.phi_van_chuyen !== quote.customer_fee
      || !Number.isFinite(pricing.tong_tien) || pricing.tong_tien < 0) {
    throw new Error(data.message || "Báo giá GHN không hợp lệ. Vui lòng thử lại.");
  }
  return data.data;
}

interface CheckoutErrorBody {
  code?: string;
  message?: string;
  shipping_quote_required?: boolean;
  pricing?: Omit<CartPricing, "phi_van_chuyen" | "tong_tien"> & {
    phi_van_chuyen: number | null;
    tong_tien: number | null;
  };
}

export function getCheckoutSubmissionError(error: unknown) {
  const response = axios.isAxiosError<CheckoutErrorBody>(error) ? error.response : undefined;
  const body = response?.data;
  const code = body?.code ?? "";
  const shippingNotReady = [
    "SHIPPING_CHECKOUT_SCHEMA_NOT_READY", "GHN_SHIPPING_NOT_CONFIGURED", "SHIPPING_QUOTE_NOT_CONFIGURED",
  ].includes(code);
  return {
    message: body?.message,
    shippingNotReady,
    needsNewQuote: body?.shipping_quote_required === true || [
      "SHIPPING_QUOTE_REQUIRED", "SHIPPING_QUOTE_INVALID", "SHIPPING_QUOTE_EXPIRED", "SHIPPING_QUOTE_CHANGED",
    ].includes(code),
    quoteInUse: ["SHIPPING_QUOTE_ALREADY_USED", "SHIPPING_QUOTE_IN_USE"].includes(code),
    unknownOutcome: !response || ["CHECKOUT_COMMIT_UNKNOWN", "CHECKOUT_ROLLBACK_UNKNOWN"].includes(code)
      || (response.status >= 500 && !shippingNotReady && code !== "SHIPPING_CHECKOUT_FAILED"),
  };
}

export interface CreateOrderData {
  ma_dia_chi: number;
  ghi_chu?: string;
  quote_id?: string;
  items: CheckoutItem[];
  ma_voucher?: number | null;
  expected_pricing: Pick<CartPricing, "tam_tinh" | "tien_giam" | "phi_van_chuyen" | "tong_tien">
    & { chi_tiet: Array<CheckoutItem & { don_gia: number; ma_flash_sale: number | null }> };
}

export interface CreatedOrder {
  ma_dh: number | string;
  tong_tien: number | string;
  trang_thai: string;
  phuong_thuc: "COD" | "BANKING";
  replayed?: boolean;
  shipping_quote_id?: string;
  estimated_delivery_at?: string | null;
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

// Pin the submitting Customer credential for this intent, even if another tab signs in.
export const checkoutIntentApi = axios.create({ baseURL: api.defaults.baseURL, timeout: 15000 });
export const checkoutIntentHeaders = (key: string, credential: string) => ({
  "Idempotency-Key": key, Authorization: `Bearer ${credential}`,
});

export async function resolveCheckoutOrder(key: string, credential: string) {
  const { data } = await checkoutIntentApi.post<{ success: boolean; data: CreatedOrder | null }>(
    "/checkout/recover", null, { headers: checkoutIntentHeaders(key, credential) });
  if (!data.success || (data.data !== null && !data.data?.ma_dh)) throw new Error("Không thể kiểm tra lượt đặt.");
  return data.data;
}

export async function createCheckoutOrder(data: CreateOrderData, key: string, credential: string) {
  const response = await checkoutIntentApi.post<{
    success: boolean;
    message: string;
    data: CreatedOrder;
  }>("/checkout", data, { headers: checkoutIntentHeaders(key, credential) });

  if (!response.data.success || !response.data.data?.ma_dh || response.data.data.phuong_thuc !== "COD") {
    throw new Error(response.data.message || "Đặt hàng thất bại.");
  }

  return response.data.data;
}

export function getUpdatedCheckoutPricing(error: unknown) {
  if (!axios.isAxiosError<CheckoutErrorBody>(error) || error.response?.status !== 409) return;
  const body = error.response.data;
  const pricing = body?.pricing;
  if (!body?.shipping_quote_required && pricing && typeof pricing.phi_van_chuyen === "number" && typeof pricing.tong_tien === "number") {
    return { pricing: { ...pricing, phi_van_chuyen: pricing.phi_van_chuyen, tong_tien: pricing.tong_tien }, message: body.message };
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

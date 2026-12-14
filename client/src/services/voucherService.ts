import axios from "axios";
import api, { publicApi } from "./api";
import type { SaleCampaign } from "../types/product";
import type { CheckoutItem } from "./checkoutService";
import type { CartItem } from "../contexts/cart-context";
import type { FreeShippingProgress } from "../utils/shippingPolicy";

export type CampaignType = "ALL" | "FLASH_SALE" | "VOUCHER";
export type CampaignStatus = "ACTIVE" | "UPCOMING" | "EXPIRED" | "DISABLED" | "EXHAUSTED";

export interface VoucherFormData {
  ma_code: string;
  ten_voucher: string;
  loai_giam: "PERCENT" | "FIXED";
  gia_tri_giam: number;
  don_toi_thieu: number;
  giam_toi_da: number | null;
  so_luong: number;
  ngay_bat_dau: string;
  ngay_ket_thuc: string;
  is_flash_sale: 0 | 1;
  trang_thai: 0 | 1;
  pham_vi_ap_dung: "ALL" | "CATEGORY";
  ma_dm_ap_dung: number | null;
}

export interface Voucher extends Omit<VoucherFormData, "gia_tri_giam" | "don_toi_thieu" | "giam_toi_da"> {
  ma_voucher: number;
  gia_tri_giam: number | string;
  don_toi_thieu: number | string;
  giam_toi_da: number | string | null;
  da_su_dung: number;
  ten_dm: string | null;
  campaign_status: CampaignStatus;
  has_orders: 0 | 1;
}

export interface PricedItem extends CheckoutItem {
  don_gia: number;
  thanh_tien: number;
  sale_campaign: SaleCampaign | null;
  ma_flash_sale: number | null;
}

export interface FlashSaleShortage {
  ma_flash_sale: number;
  ten_voucher: string;
  so_luong_yeu_cau: number;
  luot_con_lai: number;
}

export interface CartPricing {
  ma_voucher: number | null;
  voucher: { ma_voucher: number; ma_code: string; ten_voucher: string } | null;
  tam_tinh: number;
  tien_giam: number;
  phi_van_chuyen: number;
  tong_tien: number;
  free_shipping: FreeShippingProgress;
  chi_tiet: PricedItem[];
  flash_sale_shortages: FlashSaleShortage[];
}

interface FlashSale {
  ma_voucher: number;
  ten_voucher: string;
  loai_giam: Voucher["loai_giam"];
  gia_tri_giam: string | number;
  giam_toi_da: string | number | null;
  pham_vi_ap_dung: Voucher["pham_vi_ap_dung"];
  ma_dm_ap_dung: number | null;
  ten_dm: string | null;
  starts_at: string | number;
  ends_at: string | number;
  luot_con_lai: number;
}

export interface FlashSaleSchedule {
  data: FlashSale | null;
  server_time: number;
  next_change_at: number | null;
  price_version: string;
  quota_version: string;
}

export function flashSaleShortageMessage(shortage: FlashSaleShortage) {
  return `${shortage.ten_voucher} còn ${shortage.luot_con_lai} lượt cho ${shortage.so_luong_yeu_cau} sản phẩm trong giỏ. Giá bên dưới đã được cập nhật.`;
}

export function getVoucherError(error: unknown, fallback: string): string {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || fallback;
  }
  return error instanceof Error ? error.message : fallback;
}

export const getCartPricingError = (error: unknown) =>
  getVoucherError(error, "Không thể kiểm tra giá giỏ hàng. Vui lòng thử lại.");

export const toCheckoutItems = (items: CartItem[]): CheckoutItem[] => items.map((item) => ({
  ma_bien_the: item.variant.ma_bien_the,
  so_luong: item.quantity,
}));

export async function getFlashSaleSchedule(signal?: AbortSignal) {
  const response = await publicApi.get<FlashSaleSchedule>("/vouchers/flash-sale", { signal });
  return response.data;
}

export async function quoteCart(items: CheckoutItem[], signal?: AbortSignal) {
  const response = await api.post<{ data: CartPricing }>("/vouchers/quote", { items }, { signal });
  return response.data.data;
}

export async function applyVoucher(code: string, items: CheckoutItem[], signal?: AbortSignal) {
  const response = await api.post<{ data: CartPricing }>("/vouchers/apply", { code, items }, { signal });
  return response.data.data;
}

export async function previewCartPricing(items: CheckoutItem[], code: string, signal: AbortSignal) {
  if (code) {
    try {
      return { pricing: await applyVoucher(code, items, signal), voucherError: null };
    } catch (error) {
      if (signal.aborted) throw error;
      return { pricing: await quoteCart(items, signal), voucherError: getVoucherError(error, "Không thể áp dụng mã giảm giá.") };
    }
  }
  return { pricing: await quoteCart(items, signal), voucherError: null };
}

export async function getAdminVouchers(
  params: { keyword: string; status: CampaignStatus | "ALL"; type: CampaignType },
  signal?: AbortSignal,
) {
  const response = await api.get<{ data: Voucher[] }>("/vouchers/admin", { params, signal });
  return response.data.data;
}

export async function saveAdminVoucher(data: VoucherFormData, id?: number) {
  if (id === undefined) await api.post("/vouchers/admin", data);
  else await api.put(`/vouchers/admin/${id}`, data);
}

export async function setAdminVoucherStatus(id: number, status: 0 | 1) {
  await api.patch(`/vouchers/admin/${id}/status`, { trang_thai: status });
}

export async function deleteAdminVoucher(id: number) {
  await api.delete(`/vouchers/admin/${id}`);
}

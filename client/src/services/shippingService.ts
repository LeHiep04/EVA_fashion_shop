/**
 * [File]: shippingService.ts
 * [Khu vực]: Service Vận chuyển GHN
 * [Mô tả]: Gọi API Giao Hàng Nhanh (GHN): tỉnh/huyện/xã, tính phí ship và tra cứu vận đơn
 * [Hàm / Thành phần chính]: calculateShippingFee, response
 */
import api from "./api";

export interface CalculateFeeParams {
  ma_dia_chi?: number;
  tinh_thanh?: string;
  quan_huyen?: string;
  phuong_xa?: string;
  toDistrictId?: number;
  toWardCode?: string;
  weight?: number;
  insuranceValue?: number;
}

export interface ShippingFeeResult {
  phi_van_chuyen: number;
  thoi_gian_du_kien: string | null;
  district_id?: number;
  ward_code?: string;
}

/**
 * Tính phí vận chuyển và thời gian dự kiến giao hàng từ GHN
 */
export async function calculateShippingFee(params: CalculateFeeParams) {
  const response = await api.post<{
    success: boolean;
    data: ShippingFeeResult;
    message?: string;
  }>("/shipping/calculate-fee", params);

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tính phí vận chuyển GHN.");
  }

  return response.data.data;
}

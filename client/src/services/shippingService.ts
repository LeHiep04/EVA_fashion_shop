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

export interface GHNTrackingResult {
  order_code: string;
  raw_status: string;
  status_name: string;
  current_step: number; // 1: Chờ lấy hàng, 2: Đã lấy hàng, 3: Đang giao, 4: Giao thành công
  leadtime: string | null;
  order_date: string;
  to_name: string;
  to_phone: string;
  to_address: string;
  log?: Array<{
    status: string;
    updated_date: string;
  }>;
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

/**
 * Lấy chi tiết trạng thái tracking từ GHN theo mã vận đơn
 */
export async function getGHNTracking(orderCode: string) {
  const response = await api.get<{
    success: boolean;
    data: GHNTrackingResult;
    message?: string;
  }>(`/shipping/tracking/${orderCode}`);

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải thông tin tracking GHN.");
  }

  return response.data.data;
}

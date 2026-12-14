/**
 * [File]: orderService.ts
 * [Khu vực]: Service Đơn hàng
 * [Mô tả]: Gọi API đơn hàng của khách (/api/orders/my), hủy đơn và API duyệt/hoàn tiền của Admin
 * [Hàm / Thành phần chính]: getMyOrders, response, getMyOrderById, cancelMyOrder, getOrders, getOrderById, getOrderStats, updateOrderStatus
 */

import api from "./api";

export interface MyOrder {
  ma_dh: number;
  ngay_dat: string;
  tam_tinh: number;
  tien_giam: number;
  phi_van_chuyen: number;
  tong_tien: number;
  trang_thai: string;
  ma_van_don?: string | null;
  ngay_giao_du_kien?: string | null;
  trang_thai_ghn?: string | null;
  phuong_thuc: string | null;
  trang_thai_thanh_toan: string | null;
  so_loai_san_pham: number;
  tong_so_luong: number;
}

export interface OrderDetailItem {
  ma_bien_the: number;
  ten_san_pham: string;
  sku: string;
  don_gia: number;
  so_luong: number;
  thanh_tien: number;
  ten_mau: string;
  ten_size: string;
}

export interface OrderDetail extends MyOrder {
  ho_ten: string;
  so_dien_thoai: string | null;
  nguoi_nhan: string;
  sdt_nguoi_nhan: string;
  dia_chi_chi_tiet: string;
  phuong_xa: string;
  quan_huyen: string;
  tinh_thanh: string;
  ghi_chu: string | null;
  ma_giao_dich: string | null;
  so_tien: number | null;
  thoi_gian_thanh_toan: string | null;
  ghn_tracking?: {
    order_code: string;
    raw_status: string;
    status_name: string;
    current_step: number; // 1: Chờ lấy hàng, 2: Đã lấy hàng, 3: Đang giao, 4: Giao thành công
    leadtime: string | null;
    order_date?: string;
    to_name?: string;
    to_phone?: string;
    to_address?: string;
    log?: Array<{
      status: string;
      updated_date: string;
    }>;
  } | null;
  chi_tiet: OrderDetailItem[];
}

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export const getMyOrders = async () => {
  const response = await api.get<ApiResponse<MyOrder[]>>("/orders/my");

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải đơn hàng.");
  }

  return response.data.data;
};

export const getMyOrderById = async (id: number) => {
  const response = await api.get<ApiResponse<OrderDetail>>(
    `/orders/my/${id}`
  );

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải chi tiết đơn hàng.");
  }

  return response.data.data;
};

export const cancelMyOrder = async (id: number, ly_do?: string) => {
  const response = await api.patch<{ success: boolean; message?: string }>(
    `/orders/my/${id}/cancel`,
    { ly_do }
  );

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể hủy đơn hàng.");
  }

  return response.data;
};
// ADMIN: Lấy danh sách đơn hàng
export const getOrders = async (params?: {
  keyword?: string;
  status?: string;
}) => {
  const response = await api.get("/orders", { params });

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải đơn hàng.");
  }

  return response.data.data;
};

// ADMIN: Lấy chi tiết đơn hàng
export const getOrderById = async (id: number) => {
  const response = await api.get(`/orders/${id}`);

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải chi tiết đơn hàng.");
  }

  return response.data.data;
};

// ADMIN: Lấy thống kê đơn hàng
export const getOrderStats = async () => {
  const response = await api.get("/orders/stats");

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải thống kê.");
  }

  return response.data.data;
};

// ADMIN: Cập nhật trạng thái đơn hàng
export const updateOrderStatus = async (
  id: number,
  trang_thai: string
) => {
  const response = await api.patch(`/orders/${id}/status`, {
    trang_thai,
  });

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể cập nhật trạng thái.");
  }

  return response.data;
};

// ADMIN: Xác nhận đã hoàn tiền thủ công cho đơn hàng đã hủy
export const refundOrder = async (id: number) => {
  const response = await api.patch(`/orders/${id}/refund`);

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể xác nhận hoàn tiền.");
  }

  return response.data;
};
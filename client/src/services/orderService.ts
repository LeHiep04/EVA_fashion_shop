
import { isAxiosError } from "axios";
import api from "./api";
import type { AdminOrderId, Order, OrderDetail as AdminOrderDetail, OrderStats, OrderStatus, OrderStatusChange, OrderShippingFields } from "../types/order";
import type { ShipmentProcessingStatus } from "../types/shipment";

export interface MyOrder {
  ma_dh: AdminOrderId;
  ngay_dat: string;
  tam_tinh: number;
  tien_giam: number;
  phi_van_chuyen: number;
  tong_tien: number;
  trang_thai: OrderStatus;
  phuong_thuc: string | null;
  trang_thai_thanh_toan: Order["trang_thai_thanh_toan"];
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
  ten_mau: string | null;
  ten_size: string | null;
}

export interface OrderDetail extends MyOrder, OrderShippingFields {
  banking_payable_until?: string | null;
  banking_status?: string;
  banking_server_time?: string | null;
  shipment?: CustomerShipment | null;
  tracking_available?: boolean;
  can_cancel?: boolean;
  ho_ten: string;
  so_dien_thoai: string | null;
  ghi_chu: string | null;
  ma_giao_dich: string | null;
  so_tien: number | null;
  thoi_gian_thanh_toan: string | null;
  chi_tiet: OrderDetailItem[];
}

export interface CustomerShipment {
  code: string | null;
  state: ShipmentProcessingStatus;
  status: string | null;
  is_active: number;
  estimated_delivery_at: string | null;
  last_synced_at: string | null;
}

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface OrderApiError {
  status?: number;
  message: string;
}

const httpMessages: Record<number, string> = {
  400: "Yêu cầu không hợp lệ.",
  401: "Vui lòng đăng nhập lại.",
  403: "Bạn không có quyền thực hiện thao tác này.",
  404: "Không tìm thấy đơn hàng.",
  409: "Đơn hàng đã thay đổi. Vui lòng tải lại.",
  500: "Máy chủ gặp lỗi khi xử lý đơn hàng.",
};

export function getOrderApiError(error: unknown, fallback: string): OrderApiError {
  if (!isAxiosError<{ message?: string }>(error)) {
    return { message: error instanceof Error ? error.message : fallback };
  }

  const status = error.response?.status;
  if (!status) return { message: `${fallback} Không nhận được phản hồi từ máy chủ.` };

  const message = error.response?.data?.message || httpMessages[status] || fallback;
  return { status, message: `HTTP ${status} · ${message}` };
}

export const getMyOrders = async (signal?: AbortSignal, params?: { keyword: string; status: string }) => {
  const response = await api.get<ApiResponse<MyOrder[]>>("/orders/my", { signal, params });

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải đơn hàng.");
  }

  return response.data.data;
};

export const cancelMyOrder = async (id: AdminOrderId) => {
  await api.post<ApiResponse<OrderStatusChange>>(`/orders/my/${encodeURIComponent(String(id))}/cancel`, {});
};

export const getMyOrderById = async (id: number | string, signal?: AbortSignal) => {
  const response = await api.get<ApiResponse<OrderDetail>>(
    `/orders/my/${id}`, { signal }
  );

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải chi tiết đơn hàng.");
  }

  return response.data.data;
};
// ADMIN: Lấy danh sách đơn hàng
export const getOrders = async (params?: {
  keyword?: string;
  status?: string;
}, signal?: AbortSignal) => {
  const response = await api.get<ApiResponse<Order[]>>("/orders", { params, signal });

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải đơn hàng.");
  }

  return response.data.data;
};

// ADMIN: Lấy chi tiết đơn hàng
export const getOrderById = async (id: AdminOrderId, signal?: AbortSignal) => {
  const response = await api.get<ApiResponse<AdminOrderDetail>>(`/orders/${id}`, { signal });

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải chi tiết đơn hàng.");
  }

  return response.data.data;
};

// ADMIN: Lấy thống kê đơn hàng
export const getOrderStats = async (signal?: AbortSignal) => {
  const response = await api.get<ApiResponse<OrderStats>>("/orders/stats", { signal });

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể tải thống kê.");
  }

  return response.data.data;
};

// ADMIN: Cập nhật trạng thái đơn hàng
export const updateOrderStatus = async (
  id: AdminOrderId,
  trang_thai: OrderStatus,
  trang_thai_hien_tai: OrderStatus,
) => {
  const response = await api.patch<ApiResponse<OrderStatusChange>>(`/orders/${id}/status`, {
    trang_thai,
    trang_thai_hien_tai,
  });

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể cập nhật trạng thái.");
  }

  return response.data.data;
};

import type { Order, OrderStatus } from "../types/order";

export const orderStatusLabels: Record<OrderStatus, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  PACKING: "Đang đóng gói",
  SHIPPING: "Đang giao hàng",
  COMPLETED: "Đã hoàn thành",
  CANCELLED: "Đã hủy",
};

export const orderProgress: OrderStatus[] = ["PENDING", "CONFIRMED", "PACKING", "SHIPPING", "COMPLETED"];

export const orderPaymentStatusLabels: Record<NonNullable<Order["trang_thai_thanh_toan"]>, string> = {
  PENDING: "Chờ thanh toán",
  PAID: "Đã thanh toán",
  FAILED: "Thanh toán thất bại",
  REFUNDED: "Đã hoàn tiền",
};

export function getOrderStatusLabel(status: string) {
  return Object.hasOwn(orderStatusLabels, status) ? orderStatusLabels[status as OrderStatus] : "Trạng thái không xác định";
}

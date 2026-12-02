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

export function getOrderPaymentStatusLabel(order: {
  trang_thai: OrderStatus;
  phuong_thuc: string | null;
  trang_thai_thanh_toan: Order["trang_thai_thanh_toan"];
}) {
  const status = order.trang_thai_thanh_toan;
  if (order.trang_thai === "CANCELLED" && order.phuong_thuc === "COD"
    && (status === "PENDING" || status === "FAILED")) {
    return "Đã hủy thu COD";
  }
  return status ? orderPaymentStatusLabels[status] : undefined;
}

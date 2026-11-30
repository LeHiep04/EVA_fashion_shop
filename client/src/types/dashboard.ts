import type { OrderStatus } from "./order";

export interface DashboardMonthlyRevenue {
  month: string;
  revenue: string;
}

export interface DashboardStats {
  product_count: number;
  order_count: number;
  customer_count: number;
  completed_revenue: string;
  orders_by_status: Record<OrderStatus, number>;
  monthly_revenue: DashboardMonthlyRevenue[];
}

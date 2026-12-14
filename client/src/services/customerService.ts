/**
 * [File]: customerService.ts
 * [Khu vực]: Service Quản trị Khách hàng
 * [Mô tả]: Gọi API thống kê và xem chi tiết khách hàng cho Admin (/api/customers)
 * [Hàm / Thành phần chính]: getCustomers, response, getCustomerStats, getCustomerById, customerService
 */

import api from "./api";
import type {
  Customer,
  CustomerDetail,
  CustomerStats,
} from "../types/customer";

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

const getCustomers = async (keyword = "") => {
  const response = await api.get<ApiResponse<Customer[]>>(
    "/customers",
    {
      params: { keyword },
    }
  );

  return response.data.data;
};

const getCustomerStats = async () => {
  const response = await api.get<ApiResponse<CustomerStats>>(
    "/customers/stats"
  );

  return response.data.data;
};

const getCustomerById = async (id: number) => {
  const response = await api.get<ApiResponse<CustomerDetail>>(
    `/customers/${id}`
  );

  return response.data.data;
};

const customerService = {
  getCustomers,
  getCustomerStats,
  getCustomerById,
};

export default customerService;

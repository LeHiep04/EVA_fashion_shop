/**
 * [File]: api.ts
 * [Khu vực]: Hạ tầng giao tiếp API
 * [Mô tả]: Cấu hình Axios instance (baseURL, timeout 90s) và Interceptor tự gắn JWT Bearer Token
 * [Hàm / Thành phần chính]: api, token
 */
import axios from "axios";

// Khởi tạo Axios dùng chung cho toàn Frontend (timeout 90s để chờ các API AI)
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:3000/api",
  timeout: 90000,
});

// Interceptor: tự động lấy JWT eva_token gắn vào Header Authorization trước mọi request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("eva_token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export default api;
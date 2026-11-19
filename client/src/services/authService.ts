import api from "./api";

export interface AuthUser {
  ma_tk: number;
  ma_kh?: number;
  email: string;
  ho_ten: string | null;
  so_dien_thoai?: string | null;
  vai_tro: "CUSTOMER" | "ADMIN";
  trang_thai?: "ACTIVE" | "LOCKED";
}

interface AuthResponse {
  success: boolean;
  message: string;
  token?: string;
  user: AuthUser;
}

export interface RegisterData {
  ho_ten: string;
  email: string;
  mat_khau: string;
  so_dien_thoai?: string;
}

export interface LoginData {
  email: string;
  mat_khau: string;
}

export async function registerAccount(data: RegisterData) {
  const response = await api.post<AuthResponse>("/auth/register", data);

  if (!response.data.success) {
    throw new Error(response.data.message || "Đăng ký thất bại.");
  }

  return response.data;
}

export async function loginAccount(data: LoginData) {
  const response = await api.post<AuthResponse>("/auth/login", data);

  if (!response.data.success || !response.data.token) {
    throw new Error(response.data.message || "Đăng nhập thất bại.");
  }

  return response.data;
}

export async function getCurrentUser() {
  const response = await api.get<{
    success: boolean;
    user: AuthUser;
    message?: string;
  }>("/auth/me");

  if (!response.data.success) {
    throw new Error(response.data.message || "Không thể lấy thông tin tài khoản.");
  }

  return response.data.user;
}
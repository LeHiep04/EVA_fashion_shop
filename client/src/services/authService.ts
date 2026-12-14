/**
 * [File]: authService.ts
 * [Khu vực]: Service Xác thực
 * [Mô tả]: Gọi API đăng ký, đăng nhập, lấy /me, cập nhật hồ sơ, đổi mật khẩu và upload avatar
 * [Hàm / Thành phần chính]: registerAccount, response, loginAccount, getCurrentUser, updateProfile, uploadAvatar, formData, changePassword
 */
import axios from "axios";
import api from "./api";

export interface AuthUser {
  ma_tk: number;
  ma_kh?: number;
  email: string;
  ho_ten: string | null;
  so_dien_thoai?: string | null;
  gioi_tinh?: string | null;
  ngay_sinh?: string | null;
  anh_dai_dien?: string | null;
  vai_tro: "CUSTOMER" | "ADMIN";
  trang_thai?: "ACTIVE" | "LOCKED";
  is_google_account?: boolean;
  has_password?: boolean;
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

export interface UpdateProfileData {
  ho_ten: string;
  so_dien_thoai?: string;
  gioi_tinh?: string;
  ngay_sinh?: string;
}

export async function updateProfile(data: UpdateProfileData) {
  const response = await api.put<{
    success: boolean;
    message: string;
    user: AuthUser;
  }>("/auth/profile", data);

  if (!response.data.success) {
    throw new Error(response.data.message || "Cập nhật thông tin thất bại.");
  }

  return response.data.user;
}

export async function uploadAvatar(file: File) {
  const formData = new FormData();
  formData.append("avatar", file);

  const response = await api.post<{
    success: boolean;
    message: string;
    avatarUrl: string;
    user: AuthUser;
  }>("/auth/avatar", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });

  if (!response.data.success) {
    throw new Error(response.data.message || "Tải lên ảnh đại diện thất bại.");
  }

  return response.data;
}

export interface ChangePasswordData {
  mat_khau_cu?: string;
  mat_khau_moi: string;
  xac_nhan_mat_khau: string;
}

export async function changePassword(data: ChangePasswordData) {
  try {
    const response = await api.put<{
      success: boolean;
      message: string;
      user: AuthUser;
    }>("/auth/change-password", data);

    if (!response.data.success) {
      throw new Error(response.data.message || "Đổi mật khẩu thất bại.");
    }

    return response.data;
  } catch (error: unknown) {
    if (axios.isAxiosError(error)) {
      const serverMsg = error.response?.data?.message;
      if (typeof serverMsg === "string" && serverMsg.trim()) {
        throw new Error(serverMsg, { cause: error });
      }
    }
    if (error instanceof Error) {
      throw error;
    }
    throw new Error("Không thể đổi mật khẩu. Vui lòng thử lại.", {
      cause: error,
    });
  }
}
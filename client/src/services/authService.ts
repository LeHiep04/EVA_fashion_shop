import api from "./api";

export interface AuthUser {
  ma_tk: number | string;
  ma_kh?: number | string | null;
  email: string;
  ho_ten: string | null;
  so_dien_thoai?: string | null;
  vai_tro: "CUSTOMER" | "ADMIN";
  trang_thai?: "ACTIVE" | "LOCKED";
  gioi_tinh?: "NAM" | "NU" | "KHAC" | null;
  ngay_sinh?: string | null;
  has_password?: boolean;
}

export type ProfileInput = { ho_ten: string; so_dien_thoai: string | null; gioi_tinh: AuthUser["gioi_tinh"]; ngay_sinh: string | null };
export type PasswordInput = { mat_khau_cu: string; mat_khau_moi: string; xac_nhan_mat_khau: string };

export const updateProfile = async (data: ProfileInput) => (await api.put<AuthResponse>("/auth/me/profile", data)).data.user;
export const changePassword = async (data: PasswordInput) => { await api.put("/auth/me/password", data); };

export async function googleLogin(credential: string) {
  const { data } = await api.post<AuthResponse>("/auth/google", { credential });
  if (!data.success || !data.token) throw new Error("Không thể đăng nhập bằng Google.");
  return { token: data.token, user: data.user };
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
  const response = await api.post<Pick<AuthResponse, "success" | "message">>("/auth/register", data);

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

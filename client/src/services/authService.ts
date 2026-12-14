import api, { publicAuthApi } from "./api";
import {
  bearerForSession, cookieAuthApi, forgetRefreshAttempt, runBrowserAuth, sessionEpoch, sessionIs, setSession,
  signalBrowserSession, type SessionReply,
} from "./sessionClient";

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
export const changePassword = async (data: PasswordInput) => {
  const expected=sessionEpoch();
  const token=await bearerForSession(expected);
  await runBrowserAuth(async () => {
    sessionIs(expected);
    await cookieAuthApi.put("/auth/me/password",data,{headers:{Authorization:"Bearer "+token}});
    sessionIs(expected);
    forgetRefreshAttempt();
    setSession(null);
    signalBrowserSession("logout");
  });
};

export async function googleLogin(credential: string) {
  const { data } = await cookieAuthApi.post<SessionReply & { success: boolean }>("/auth/google", { credential });
  if (!data.success || !data.token) throw new Error("Không thể đăng nhập bằng Google.");
  return data;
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

export type MfaChallenge = { challenge: string; expiresIn: number };
export type AdminLoginChallenge = MfaChallenge & { mfaRequired: true; flow: "verify" | "setup"; canRecover: boolean };
export type MfaEnrollment = MfaChallenge & { qr: string; setupKey: string };
export type AdminSession = SessionReply;
export type MfaManagementAction = "rotate" | "recoveryCodes";
export type RecoveryCodes = { recoveryCodes: string[] };

export async function registerAccount(data: RegisterData) {
  const response = await api.post<Pick<AuthResponse, "success" | "message">>("/auth/register", data);

  if (!response.data.success) {
    throw new Error(response.data.message || "Đăng ký thất bại.");
  }

  return response.data;
}

export async function loginAccount(data: LoginData) {
  const response = await cookieAuthApi.post<(SessionReply & { success: boolean; message: string }) | AdminLoginChallenge>("/auth/login", data);

  if ("mfaRequired" in response.data && response.data.mfaRequired) return response.data;
  const result = response.data as SessionReply & { success: boolean; message: string };
  if (!result.success || !result.token) {
    throw new Error(result.message || "Đăng nhập thất bại.");
  }

  return result;
}

export const verifyAdminMfa = (challenge: string, code: string) =>
  runBrowserAuth(async () => (await cookieAuthApi.post<AdminSession>("/auth/mfa/verify", { challenge, code })).data);
export const startMfaEnrollment = async (challenge: string, grant: string) =>
  (await publicAuthApi.post<MfaEnrollment>("/auth/mfa/enroll/start", { challenge, grant })).data;
export const recoverAdminMfa = async (challenge: string, code: string) =>
  (await publicAuthApi.post<MfaEnrollment>("/auth/mfa/recover", { challenge, code })).data;
export const confirmMfaEnrollment = async (challenge: string, code: string) =>
  (await publicAuthApi.post<RecoveryCodes>("/auth/mfa/enroll/confirm", { challenge, code })).data;

export const beginMfaManagement = async (action: MfaManagementAction, password: string) =>
  (await api.post<MfaChallenge>("/auth/mfa/manage/challenge", { action, password })).data;
export const rotateMfaDevice = async (challenge: string, code: string) =>
  (await api.post<MfaEnrollment>("/auth/mfa/manage/rotate", { challenge, code })).data;
export const regenerateMfaCodes = async (challenge: string, code: string) =>
  (await api.post<RecoveryCodes>("/auth/mfa/manage/recovery-codes", { challenge, code })).data;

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

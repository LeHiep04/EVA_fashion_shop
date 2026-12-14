
import {
  register,
  login,
  getCurrentUser,
} from "../services/auth.service.js";
import { loginWithGoogle, googleEnabled, readGoogleIdentity } from "../services/social-auth.service.js";
import { AccountError, changeCustomerPassword, updateCustomerProfile } from "../services/profile.service.js";
import { authRateLimited } from "../middlewares/auth-rate-limit.js";
import { isExistingPassword, isNewPassword } from "../utils/auth-input.js";
import { sendMfaError } from "./admin-mfa.controller.js";
import { MfaError } from "../services/admin-mfa-store.js";
import { revokeCustomerCookie, SessionError } from "../services/customer-session.js";
import { clearRefreshCookie, refreshCookie, sendCustomerSession } from "./session.controller.js";

export const registerAccount = async (req, res) => {
  try {
    const { ho_ten, email, mat_khau, so_dien_thoai } = req.body ?? {};

    if (typeof ho_ten !== "string" || !ho_ten.trim() || typeof email !== "string" || !email.trim() || !mat_khau) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập họ tên, email và mật khẩu.",
      });
    }

    if (!isNewPassword(mat_khau)) {
      return res.status(400).json({
        success: false,
        message: "Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.",
      });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (email.trim().length > 150 || !emailRegex.test(email.trim()) || [...ho_ten.trim()].length > 120 ||
        (so_dien_thoai != null && so_dien_thoai !== "" && (typeof so_dien_thoai !== "string" || !/^\+?[0-9]{8,15}$/.test(so_dien_thoai)))) {
      return res.status(400).json({
        success: false,
        message: "Thông tin tài khoản không hợp lệ.",
      });
    }

    await register({
      ho_ten,
      email,
      mat_khau,
      so_dien_thoai,
    });

    return res.status(202).json({
      success: true,
      message: "Đã tiếp nhận yêu cầu. Vui lòng thử đăng nhập hoặc kiểm tra lại thông tin.",
    });
  } catch {
    return res.status(500).json({ success: false, message: "Không thể đăng ký tài khoản." });
  }
};

export const loginAccount = async (req, res) => {
  try {
    const { email, mat_khau } = req.body ?? {};

    if (typeof email !== "string" || !email.trim() || email.trim().length > 150 || !isExistingPassword(mat_khau)) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập email và mật khẩu.",
      });
    }

    const result = await login({ email, mat_khau });

    if (result.mfaRequired) return res.status(202).json({ success: true, ...result });
    await revokeCustomerCookie(refreshCookie(req));
    return sendCustomerSession(res,result);
  } catch (error) {
    if (error instanceof MfaError && error.status !== 401) return sendMfaError(res, error);
    const invalid = error.status === 401;
    return res.status(invalid ? 401 : error instanceof SessionError ? error.status : 500).json({
      success: false,
      message: invalid ? "Email hoặc mật khẩu không chính xác." : "Không thể đăng nhập.",
    });
  }
};

export const getMe = async (req, res) => {
  try {
    const user = await getCurrentUser(req.user.ma_tk);

    return res.json({
      success: true,
      user,
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Không thể lấy thông tin tài khoản.",
    });
  }
};
export const googleLogin = async (req, res, limitIdentity) => {
  try {
    const { credential } = req.body ?? {};
    if (Object.keys(req.body ?? {}).some(key => key !== "credential")) throw new AccountError(400, "Dữ liệu đăng nhập Google không hợp lệ.");

    const identity = await readGoogleIdentity(credential);
    const retry = await limitIdentity(identity.sub);
    if (retry) return authRateLimited(res, retry);
    const result = await loginWithGoogle(identity);

    await revokeCustomerCookie(refreshCookie(req));
    return sendCustomerSession(res,result);
  } catch (error) {
    const status = error instanceof AccountError || error instanceof SessionError ? error.status : 500;
    const publicStatus = [403, 409].includes(status) ? 401 : status;
    return res.status(publicStatus).json({ success: false,
      message: "Không thể đăng nhập bằng Google. Vui lòng thử lại hoặc dùng phương thức đăng nhập đã đăng ký." });
  }
};

export const googleConfiguration = (req, res) => {
  const enabled = googleEnabled();

  return res.json({
    enabled,
    clientId: enabled ? process.env.GOOGLE_CLIENT_ID : null,
  });
};

export const updateProfile = async (req, res) => {
  try {
    const user = await updateCustomerProfile(req.user.ma_tk, req.body);
    return res.json({ success: true, user });
  } catch (error) {
    return res.status(error instanceof AccountError ? error.status : 500).json({ success: false,
      message: error instanceof AccountError ? error.message : "Không thể cập nhật hồ sơ." });
  }
};

export const changePassword = async (req, res) => {
  try {
    await changeCustomerPassword(req.user.ma_tk, req.body);
    clearRefreshCookie(res);
    return res.sendStatus(204);
  } catch (error) {
    return res.status(error instanceof AccountError ? error.status : 500).json({ success: false,
      message: error instanceof AccountError ? error.message : "Không thể đổi mật khẩu." });
  }
};

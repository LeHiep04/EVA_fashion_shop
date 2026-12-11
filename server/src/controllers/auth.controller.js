
import {
  register,
  login,
  getCurrentUser,
} from "../services/auth.service.js";
import { loginWithGoogle, googleEnabled } from "../services/social-auth.service.js";
import { AccountError, changeCustomerPassword, updateCustomerProfile } from "../services/profile.service.js";
export const registerAccount = async (req, res) => {
  try {
    const { ho_ten, email, mat_khau, so_dien_thoai } = req.body ?? {};

    if (typeof ho_ten !== "string" || !ho_ten.trim() || typeof email !== "string" || !email.trim() || !mat_khau) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập họ tên, email và mật khẩu.",
      });
    }

    if (typeof mat_khau !== "string" || mat_khau.length < 8 || Buffer.byteLength(mat_khau) > 72 || !mat_khau.trim() || mat_khau.includes("\0")) {
      return res.status(400).json({
        success: false,
        message: "Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.",
      });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (email.trim().length > 150 || !emailRegex.test(email.trim()) || [...ho_ten.trim()].length > 120 ||
        (so_dien_thoai && (typeof so_dien_thoai !== "string" || !/^\+?[0-9]{8,15}$/.test(so_dien_thoai)))) {
      return res.status(400).json({
        success: false,
        message: "Thông tin tài khoản không hợp lệ.",
      });
    }

    const user = await register({
      ho_ten,
      email,
      mat_khau,
      so_dien_thoai,
    });

    return res.status(201).json({
      success: true,
      message: "Đăng ký tài khoản thành công.",
      user,
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ success: false, message: "Email hoặc số điện thoại đã được sử dụng." });
    return res.status(error.status || 500).json({
      success: false,
      message: error.status
        ? error.message
        : "Không thể đăng ký tài khoản.",
    });
  }
};

export const loginAccount = async (req, res) => {
  try {
    const { email, mat_khau } = req.body ?? {};

    if (typeof email !== "string" || !email.trim() || email.trim().length > 150 || typeof mat_khau !== "string" || !mat_khau || Buffer.byteLength(mat_khau) > 1024) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập email và mật khẩu.",
      });
    }

    const result = await login({ email, mat_khau });

    return res.json({
      success: true,
      message: "Đăng nhập thành công.",
      ...result,
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      message: error.status
        ? error.message
        : "Không thể đăng nhập.",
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
export const googleLogin = async (req, res) => {
  try {
    const { credential } = req.body ?? {};
    if (Object.keys(req.body ?? {}).some(key => key !== "credential")) throw new AccountError(400, "Dữ liệu đăng nhập Google không hợp lệ.");

    const result = await loginWithGoogle(credential);

    return res.json({
      success: true,
      message: "Đăng nhập Google thành công.",
      ...result,
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      message: error instanceof AccountError
        ? error.message
        : "Không thể đăng nhập bằng Google.",
    });
  }
};

export const googleConfiguration = (_req, res) => res.json({ enabled: googleEnabled() });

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
    return res.sendStatus(204);
  } catch (error) {
    return res.status(error instanceof AccountError ? error.status : 500).json({ success: false,
      message: error instanceof AccountError ? error.message : "Không thể đổi mật khẩu." });
  }
};

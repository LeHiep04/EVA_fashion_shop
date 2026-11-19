
import {
  register,
  login,
  getCurrentUser,
} from "../services/auth.service.js";
import { loginWithGoogle } from "../services/social-auth.service.js";
export const registerAccount = async (req, res) => {
  try {
    const { ho_ten, email, mat_khau, so_dien_thoai } = req.body;

    if (!ho_ten?.trim() || !email?.trim() || !mat_khau) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập họ tên, email và mật khẩu.",
      });
    }

    if (mat_khau.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Mật khẩu phải có ít nhất 8 ký tự.",
      });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(email.trim())) {
      return res.status(400).json({
        success: false,
        message: "Email không hợp lệ.",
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
    console.error("Register error:", error);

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
    const { email, mat_khau } = req.body;

    if (!email?.trim() || !mat_khau) {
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
    console.error("Login error:", error);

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
      message: error.message || "Không thể lấy thông tin tài khoản.",
    });
  }
};
export const googleLogin = async (req, res) => {
  try {
    const { credential } = req.body;

    const result = await loginWithGoogle(credential);

    return res.json({
      success: true,
      message: "Đăng nhập Google thành công.",
      ...result,
    });
  } catch (error) {
    console.error("Google Login error:", error);

    return res.status(error.status || 500).json({
      success: false,
      message: error.status
        ? error.message
        : "Không thể đăng nhập bằng Google.",
    });
  }
};
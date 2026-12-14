/**
 * [File]: auth.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module auth.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: registerAccount, emailRegex, user, loginAccount, result, getMe, googleLogin, updateUserProfile
 */

import {
  register,
  login,
  getCurrentUser,
  updateProfile,
  updateAvatar,
  changePassword,
} from "../services/auth.service.js";
import { loginWithGoogle } from "../services/social-auth.service.js";
import { uploadAvatarToCloudinary } from "../services/cloudinary-upload.service.js";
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

export const updateUserProfile = async (req, res) => {
  try {
    const { ho_ten, so_dien_thoai, gioi_tinh, ngay_sinh } = req.body;

    if (!ho_ten?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Họ và tên không được để trống.",
      });
    }

    const updatedUser = await updateProfile(req.user.ma_tk, {
      ho_ten: ho_ten.trim(),
      so_dien_thoai: so_dien_thoai?.trim() || null,
      gioi_tinh: gioi_tinh || "KHAC",
      ngay_sinh: ngay_sinh || null,
    });

    return res.json({
      success: true,
      message: "Cập nhật thông tin thành công.",
      user: updatedUser,
    });
  } catch (error) {
    console.error("Update profile error:", error);
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(400).json({
        success: false,
        message: "Số điện thoại này đã được sử dụng bởi tài khoản khác.",
      });
    }
    return res.status(error.status || 500).json({
      success: false,
      message: error.message || "Không thể cập nhật thông tin.",
    });
  }
};

export const uploadUserAvatar = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng chọn ảnh đại diện.",
      });
    }

    const { url } = await uploadAvatarToCloudinary(req.file);
    const updatedUser = await updateAvatar(req.user.ma_tk, url);

    return res.json({
      success: true,
      message: "Cập nhật ảnh đại diện thành công.",
      avatarUrl: url,
      user: updatedUser,
    });
  } catch (error) {
    console.error("Upload avatar error:", error);
    return res.status(error.status || 500).json({
      success: false,
      message: error.message || "Không thể tải lên ảnh đại diện.",
    });
  }
};

export const changeUserPassword = async (req, res) => {
  try {
    const { mat_khau_cu, mat_khau_moi, xac_nhan_mat_khau } = req.body;

    if (!mat_khau_moi) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập mật khẩu mới.",
      });
    }

    if (String(mat_khau_moi).length < 8) {
      return res.status(400).json({
        success: false,
        message: "Mật khẩu mới phải có ít nhất 8 ký tự.",
      });
    }

    if (
      xac_nhan_mat_khau !== undefined &&
      mat_khau_moi !== xac_nhan_mat_khau
    ) {
      return res.status(400).json({
        success: false,
        message: "Mật khẩu xác nhận không khớp.",
      });
    }

    const updatedUser = await changePassword(req.user.ma_tk, {
      mat_khau_cu,
      mat_khau_moi,
    });

    return res.json({
      success: true,
      message: "Đổi mật khẩu thành công.",
      user: updatedUser,
    });
  } catch (error) {
    console.error("Change password error:", error);
    return res.status(error.status || 500).json({
      success: false,
      message: error.status
        ? error.message
        : "Không thể đổi mật khẩu. Vui lòng thử lại.",
    });
  }
};
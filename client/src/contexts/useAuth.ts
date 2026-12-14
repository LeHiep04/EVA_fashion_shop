/**
 * [File]: useAuth.ts
 * [Khu vực]: Custom Hook
 * [Mô tả]: Hook truy cập nhanh thông tin đăng nhập từ AuthProvider
 * [Hàm / Thành phần chính]: useAuth, context
 */
import { useContext } from "react";
import { AuthContext } from "./authContext";

export const useAuth = () => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth phải được sử dụng bên trong AuthProvider.");
  }

  return context;
};
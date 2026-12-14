/**
 * [File]: AuthProvider.tsx
 * [Khu vực]: Context xác thực
 * [Mô tả]: Quản lý phiên đăng nhập (user, login, register, logout), đọc/lưu eva_token ở localStorage
 * [Hàm / Thành phần chính]: AuthProvider, checkAuth, token, currentUser, login, result, register, logout
 */
import { useEffect, useState, type ReactNode } from "react";

import {
  getCurrentUser,
  loginAccount,
  registerAccount,
  type AuthUser,
  type LoginData,
  type RegisterData,
} from "../services/authService";

import { AuthContext } from "./authContext";

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const checkAuth = async () => {
      const token = localStorage.getItem("eva_token");

      if (token) {
        try {
          const currentUser = await getCurrentUser();

          if (active) setUser(currentUser);
        } catch {
          localStorage.removeItem("eva_token");

          if (active) setUser(null);
        }
      }

      if (active) setLoading(false);
    };

    checkAuth();

    return () => {
      active = false;
    };
  }, []);

  const login = async (data: LoginData) => {
    const result = await loginAccount(data);

    localStorage.setItem("eva_token", result.token!);
    setUser(result.user);
  };

  const register = async (data: RegisterData) => {
    await registerAccount(data);
  };

  const logout = () => {
    localStorage.removeItem("eva_token");
    setUser(null);
  };

  const updateUser = (updatedUser: AuthUser) => {
    setUser(updatedUser);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: !!user,
        login,
        register,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
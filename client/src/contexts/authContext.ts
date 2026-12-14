/**
 * [File]: authContext.ts
 * [Khu vực]: Context xác thực
 * [Mô tả]: Khai báo React Context cho Auth
 * [Hàm / Thành phần chính]: AuthContext
 */
import { createContext } from "react";
import type { AuthUser, LoginData, RegisterData } from "../services/authService";

export interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (data: LoginData) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => void;
  updateUser: (user: AuthUser) => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(
  undefined
);
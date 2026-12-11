import { createContext } from "react";
import type { AuthUser, LoginData, RegisterData } from "../services/authService";

export interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (data: LoginData) => Promise<void>;
  loginGoogle: (credential: string) => Promise<void>;
  updateUser: (user: AuthUser) => void;
  register: (data: RegisterData) => Promise<void>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(
  undefined
);

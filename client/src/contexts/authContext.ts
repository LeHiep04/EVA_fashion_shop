import { createContext } from "react";
import type { AdminLoginChallenge, AdminSession, AuthUser, LoginData, RegisterData } from "../services/authService";

export interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (data: LoginData) => Promise<AdminLoginChallenge | null>;
  acceptAdmin: (session: AdminSession) => void;
  recoveryCodes: string[] | null;
  showRecoveryCodes: (codes: string[]) => void;
  clearRecoveryCodes: () => void;
  loginGoogle: (credential: string) => Promise<void>;
  updateUser: (user: AuthUser) => void;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(
  undefined
);

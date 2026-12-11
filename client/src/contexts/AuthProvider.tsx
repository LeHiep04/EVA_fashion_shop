import { useEffect, useState, type ReactNode } from "react";
import { isAxiosError } from "axios";

import {
  getCurrentUser,
  loginAccount,
  googleLogin,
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

          if (active && localStorage.getItem("eva_token") === token) setUser(currentUser);
        } catch (error) {
          if (active && localStorage.getItem("eva_token") === token) {
            if (isAxiosError(error) && [401, 403].includes(error.response?.status ?? 0)) localStorage.removeItem("eva_token");
            setUser(null);
          }
        }
      } else if (active) {
        setUser(null);
      }

      if (active) setLoading(false);
    };

    checkAuth();
    const synchronize = (event: StorageEvent) => {
      if (event.key !== "eva_token") return;
      setLoading(true);
      setUser(null);
      void checkAuth();
    };
    window.addEventListener("storage", synchronize);

    return () => {
      active = false;
      window.removeEventListener("storage", synchronize);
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

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: !!user,
        login,
        loginGoogle: async credential => {
          const result = await googleLogin(credential);
          localStorage.setItem("eva_token", result.token);
          setUser(result.user);
        },
        updateUser: updated => setUser(current => current && String(current.ma_tk) === String(updated.ma_tk) ? updated : current),
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

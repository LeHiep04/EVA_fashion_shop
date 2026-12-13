import { useLayoutEffect, useEffect, useState, type ReactNode } from "react";
import { isAxiosError } from "axios";
import { useLocation } from "react-router-dom";

import {
  getCurrentUser,
  loginAccount,
  googleLogin,
  registerAccount,
  type AdminSession,
  type AuthUser,
  type LoginData,
  type RegisterData,
} from "../services/authService";

import { switchOwner } from "../components/chatbot/chatSession";
import { AuthContext } from "./authContext";
import { currentAdminToken, setAdminToken } from "../services/api";

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [adminExpiry, setAdminExpiry] = useState(0);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  useLayoutEffect(() => {
    switchOwner(loading ? "loading" : user ? `account:${user.ma_tk}` : "guest", user && !loading ? currentAdminToken() ?? localStorage.getItem("eva_token") : null);
  }, [loading, user]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (pathname === "/mfa/recovery-codes") {
        // Keep the UI handoff intact while the revoked Admin session leaves its protected route.
        if (!currentAdminToken()) setUser(null);
      } else setRecoveryCodes(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    let active = true;

    const checkAuth = async () => {
      const token = localStorage.getItem("eva_token");

      if (token) {
        try {
          const currentUser = await getCurrentUser();

          if (active && !currentAdminToken() && localStorage.getItem("eva_token") === token) setUser(currentUser);
        } catch (error) {
          if (active && !currentAdminToken() && localStorage.getItem("eva_token") === token) {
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
      if (event.key !== "eva_token" || currentAdminToken()) return;
    switchOwner("transition");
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

  useEffect(() => {
    if (!adminExpiry) return;
    const expire = () => {
      setAdminToken(null);
      setAdminExpiry(0);
      setUser(null);
    };
    const timer = window.setTimeout(expire, Math.max(0, adminExpiry - Date.now()));
    window.addEventListener("eva-admin-session-expired", expire);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("eva-admin-session-expired", expire);
    };
  }, [adminExpiry]);

  const login = async (data: LoginData) => {
    const result = await loginAccount(data);
    if ("mfaRequired" in result) return result;
    switchOwner("transition");
    setAdminToken(null);
    setAdminExpiry(0);
    localStorage.setItem("eva_token", result.token);
    setUser(result.user);
    return null;
  };

  const acceptAdmin = (session: AdminSession) => {
    switchOwner("transition");
    localStorage.removeItem("eva_token");
    setAdminToken(session.token);
    setAdminExpiry(Date.now() + session.expiresIn * 1000);
    setUser(session.user);
  };

  const register = async (data: RegisterData) => {
    await registerAccount(data);
  };

  const logout = () => {
    switchOwner("transition");
    localStorage.removeItem("eva_token");
    setAdminToken(null);
    setAdminExpiry(0);
    setRecoveryCodes(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: !!user,
        login,
        acceptAdmin,
        recoveryCodes,
        showRecoveryCodes: codes => {
          localStorage.removeItem("eva_token");
          setAdminToken(null);
          setAdminExpiry(0);
          setRecoveryCodes(codes);
        },
        clearRecoveryCodes: () => setRecoveryCodes(null),
        loginGoogle: async credential => {
          const result = await googleLogin(credential);
    switchOwner("transition");
          setAdminToken(null);
          setAdminExpiry(0);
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

import { useLayoutEffect, useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { googleLogin, loginAccount, registerAccount, type AuthUser } from "../services/authService";
import { switchOwner } from "../components/chatbot/chatSession";
import { AuthContext } from "./authContext";
import {
  cookieAuthApi, currentSession, forgetRefreshAttempt, refreshCustomer, runBrowserAuth, sessionEventKey,
  setSession, signalBrowserSession, watchSession,
} from "../services/sessionClient";
import { publicAuthApi } from "../services/api";

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [adminExpiry, setAdminExpiry] = useState(0);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  useLayoutEffect(() => {
    const current = currentSession();
    switchOwner(loading ? "loading" : user ? `account:${user.ma_tk}` : "guest", !loading ? current?.sessionId ?? null : null);
  }, [loading,user]);

  useEffect(() => {
    if (pathname !== "/mfa/recovery-codes") return;

    return () => {
      setRecoveryCodes(null);
    };
  }, [pathname]);

  useEffect(() => {
    let active = true;
    let revision = 0;
    const unwatch = watchSession(() => {
      const current=currentSession();
      switchOwner(current ? `account:${current.user.ma_tk}` : "guest",current?.sessionId ?? null);
      setUser(current?.user ?? null);
      setAdminExpiry(current?.user.vai_tro === "ADMIN" ? current.deadline : 0);
    });
    const restore = async () => {
      const now = ++revision;
      setLoading(true);
      await refreshCustomer();
      if (active && now === revision) setLoading(false);
    };
    for (const storage of ["localStorage","sessionStorage"] as const) {
      try { window[storage].removeItem("eva_token"); } catch { /* No credentials are loaded from storage. */ }
    }
    void restore();
    const synchronize = (event: StorageEvent) => {
      if (event.key !== sessionEventKey || currentSession()?.user.vai_tro === "ADMIN") return;
      let change;
      try { change = JSON.parse(event.newValue ?? "null")?.change; } catch { return; }
      if (change !== "customer" && change !== "logout") return;
      ++revision;
      forgetRefreshAttempt();
      setSession(null);
      if (change === "customer") void restore();
      else setLoading(false);
    };
    window.addEventListener("storage", synchronize);
    return () => {
      active = false;
      unwatch();
      window.removeEventListener("storage", synchronize);
    };
  }, []);

  useEffect(() => {
    if (!adminExpiry) return;
    const timer = window.setTimeout(() => {
      if (currentSession()?.user.vai_tro === "ADMIN") setSession(null);
    },Math.max(0,adminExpiry-Date.now()));
    return () => window.clearTimeout(timer);
  }, [adminExpiry]);

  const logout = () => runBrowserAuth(async () => {
    const current = currentSession();
    if (current?.user.vai_tro === "ADMIN") {
      await publicAuthApi.post("/auth/session/admin-logout",null,{headers:{Authorization:"Bearer "+current.token}});
    } else {
      await cookieAuthApi.post("/auth/session/logout",null,{headers:current ? {Authorization:"Bearer "+current.token} : {}});
      forgetRefreshAttempt();
      signalBrowserSession("logout");
    }
    setRecoveryCodes(null);
    setSession(null);
  });
  return (
    <AuthContext.Provider value={{
      user, loading, isAuthenticated: !!user,
      login: data => runBrowserAuth(async () => {
        const result = await loginAccount(data);
        if ("mfaRequired" in result) return result;
        forgetRefreshAttempt();
        setSession(result);
        signalBrowserSession("customer");
        return null;
      }),
      acceptAdmin: session => {
        forgetRefreshAttempt();
        setSession(session);
        signalBrowserSession("logout");
      },
      recoveryCodes,
      showRecoveryCodes: codes => {
        setSession(null);
        setRecoveryCodes(codes);
      },
      clearRecoveryCodes: () => setRecoveryCodes(null),
      loginGoogle: credential => runBrowserAuth(async () => {
        const result = await googleLogin(credential);
        forgetRefreshAttempt();
        setSession(result);
        signalBrowserSession("customer");
      }),
      updateUser: updated => setUser(current => current && String(current.ma_tk) === String(updated.ma_tk) ? updated : current),
      register: async data => { await registerAccount(data); },
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

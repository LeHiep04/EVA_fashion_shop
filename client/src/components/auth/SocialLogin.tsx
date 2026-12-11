import { useEffect, useRef, useState } from "react";
import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";
import { useNavigate } from "react-router-dom";
import { isAxiosError } from "axios";
import { useAuth } from "../../contexts/useAuth";
import api from "../../services/api";
import "./social-login.css";

function SocialLoginContent() {
  const { loginGoogle } = useAuth();
  const navigate = useNavigate();
  const active = useRef(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleCredential(credential?: string) {
    if (active.current) return;
    if (!credential) { setError("Không nhận được thông tin xác thực Google."); return; }
    active.current = true;
    setError("");
    setLoading(true);
    try {
      await loginGoogle(credential);
      navigate("/", { replace: true });
    } catch (error) {
      setError(isAxiosError(error) ? error.response?.data?.message || "Không thể đăng nhập bằng Google." : "Không thể đăng nhập bằng Google.");
    } finally { active.current = false; setLoading(false); }
  }

  return <div className="social-login">
    <div className="social-divider"><span>Hoặc tiếp tục với</span></div>
    <div className="social-google-button">
      <GoogleLogin onSuccess={response => void handleCredential(response.credential)}
        onError={() => setError("Không thể kết nối với Google.")} theme="outline" size="large" width="260" text="continue_with" />
    </div>
    {loading && <p className="social-loading" role="status">Đang đăng nhập bằng Google…</p>}
    {error && <p className="social-error" role="alert">{error}</p>}
  </div>;
}

export default function SocialLogin() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const configured = import.meta.env.VITE_GOOGLE_LOGIN_ENABLED === "true" &&
    typeof clientId === "string" && /^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(clientId);
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!configured) return;
    const controller = new AbortController();
    void api.get<{ enabled: boolean }>("/auth/google/config", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setEnabled(data.enabled === true);
    }).catch(() => {});
    return () => controller.abort();
  }, [configured]);
  if (!configured || !enabled) return null;
  return <GoogleOAuthProvider clientId={clientId} locale="vi"><SocialLoginContent /></GoogleOAuthProvider>;
}

import { useEffect, useState } from "react";
import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../contexts/useAuth";
import { useAuthRequest } from "../../hooks/useAuthRequest";
import api from "../../services/api";
import "./social-login.css";

function SocialLoginContent() {
  const { loginGoogle } = useAuth();
  const navigate = useNavigate();
  const [providerError, setProviderError] = useState("");
  const { run, loading, waiting, error } = useAuthRequest();

  async function handleCredential(credential?: string) {
    if (loading || waiting) return;
    if (!credential) {
      setProviderError("Không nhận được thông tin xác thực Google.");
      return;
    }
    setProviderError("");
    await run(async () => {
      await loginGoogle(credential);
      navigate("/", { replace: true });
    }, "Không thể đăng nhập bằng Google. Vui lòng thử lại hoặc dùng phương thức đăng nhập đã đăng ký.");
  }

  return <div className="social-login">
    <div className="social-divider"><span>Hoặc tiếp tục với</span></div>
    <div className="social-google-button" inert={loading || waiting}>
      <GoogleLogin onSuccess={response => void handleCredential(response.credential)}
        onError={() => setProviderError("Không thể kết nối với Google.")} theme="outline" size="large" width="260" text="continue_with" />
    </div>
    {loading && <p className="social-loading" role="status">Đang đăng nhập bằng Google…</p>}
    {(error || providerError) && <p className="social-error" role="alert">{error || providerError}</p>}
  </div>;
}

export default function SocialLogin() {
  const [clientId, setClientId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void api
      .get<{
        enabled: boolean;
        clientId: string | null;
      }>("/auth/google/config", {
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (controller.signal.aborted) return;

        const valid =
          data.enabled === true &&
          typeof data.clientId === "string" &&
          /^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(
            data.clientId
          );

        setClientId(valid ? data.clientId : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setClientId(null);
        }
      });

    return () => controller.abort();
  }, []);

  if (!clientId) return null;

  return (
    <GoogleOAuthProvider clientId={clientId} locale="vi">
      <SocialLoginContent />
    </GoogleOAuthProvider>
  );
}

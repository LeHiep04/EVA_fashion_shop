/**
 * [File]: SocialLogin.tsx
 * [Khu vực]: Xác thực Google
 * [Mô tả]: Nút Đăng nhập bằng Google (@react-oauth/google) gửi credential lên /api/auth/google
 * [Hàm / Thành phần chính]: SocialLoginContent, handleGoogleSuccess, response, requestError, SocialLogin, clientId
 */
import { useState } from "react";
import {
  GoogleLogin,
  GoogleOAuthProvider,
} from "@react-oauth/google";

import api from "../../services/api";
import "./social-login.css";

interface GoogleAuthResponse {
  success: boolean;
  token: string;
  user: {
    ma_tk: number;
    email: string;
    vai_tro: string;
  };
  message?: string;
}

function SocialLoginContent() {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleGoogleSuccess = async (credential?: string) => {
    if (!credential) {
      setError("Không nhận được token từ Google.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const response = await api.post<GoogleAuthResponse>(
        "/auth/google",
        { credential }
      );

      if (!response.data.success || !response.data.token) {
        throw new Error("Đăng nhập Google không thành công.");
      }

      localStorage.setItem("eva_token", response.data.token);

      // AuthProvider đọc token và lấy user khi ứng dụng tải lại.
      window.location.assign("/");
    } catch (err: unknown) {
      const requestError = err as {
        response?: {
          data?: {
            message?: string;
          };
        };
        message?: string;
      };

      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          "Không thể đăng nhập bằng Google."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="social-login">
      <div className="social-divider">
        <span>Hoặc tiếp tục với</span>
      </div>

      <div className="social-google-button">
        <GoogleLogin
          onSuccess={(response) =>
            void handleGoogleSuccess(response.credential)
          }
          onError={() =>
            setError("Không thể kết nối với Google.")
          }
          theme="outline"
          size="large"
          width="320"
          text="continue_with"
        />
      </div>

      {loading && (
        <p className="social-loading">
          Đang đăng nhập bằng Google...
        </p>
      )}

      {error && <p className="social-error">{error}</p>}
    </div>
  );
}

export default function SocialLogin() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

  if (!clientId) {
    return (
      <p className="social-error">
        Đăng nhập bằng Google chưa được thiết lập.
      </p>
    );
  }

  return (
    <GoogleOAuthProvider clientId={clientId} locale="vi">
      <SocialLoginContent />
    </GoogleOAuthProvider>
  );
}

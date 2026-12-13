
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import SocialLogin from "../components/auth/SocialLogin";
import AuthLayout from "../components/auth/AuthLayout";
import { useAuth } from "../contexts/useAuth";
import { useAuthRequest } from "../hooks/useAuthRequest";
import AdminMfaLogin from "../components/auth/AdminMfaLogin";
import type { AdminLoginChallenge } from "../services/authService";

const Login = () => {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [matKhau, setMatKhau] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [adminProof, setAdminProof] = useState<AdminLoginChallenge | null>(null);
  const { run, error, loading, waiting } = useAuthRequest();
  const [passwordChanged] = useState(() => {
    try { return sessionStorage.getItem("eva_password_changed") === "1"; } catch { return false; }
  });
  useEffect(() => {
    if (!passwordChanged) return;
    try { sessionStorage.removeItem("eva_password_changed"); } catch { /* The notice is informational. */ }
  }, [passwordChanged]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await run(async () => {
      const proof = await login({
        email,
        mat_khau: matKhau,
      });

      if (proof) {
        setMatKhau("");
        setAdminProof(proof);
      } else navigate("/");
    }, "Đăng nhập thất bại. Vui lòng thử lại.");
  };
    const location = useLocation();

    const successMessage = (
    location.state as { message?: string } | null
    )?.message ?? (passwordChanged ? "Đã đổi mật khẩu. Vui lòng đăng nhập lại." : undefined);

  if (adminProof) return <AdminMfaLogin proof={adminProof} restart={() => setAdminProof(null)} />;

  return (
    <AuthLayout
      title="Chào mừng trở lại"
      subtitle="Đăng nhập để tiếp tục hành trình phong cách của bạn."
      footerText="Chưa có tài khoản?"
      footerLink="/register"
      footerLinkText="Đăng ký ngay"
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        {error && <div className="auth-error" role="alert">{error}</div>}
        {successMessage && (
        <div className="auth-success">{successMessage}</div>
        )}
        <div className="auth-field">
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            type="email"
            placeholder="Nhập địa chỉ email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </div>

        <div className="auth-field">
          <label htmlFor="login-password">Mật khẩu</label>

          <div className="auth-password-wrapper">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              placeholder="Nhập mật khẩu"
              value={matKhau}
              onChange={(e) => setMatKhau(e.target.value)}
              required
              autoComplete="current-password"
            />

            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
            >
              {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
        </div>

        <div className="auth-form-options">
          <span></span>
          <Link to="/login" className="auth-small-link">
            Quên mật khẩu?
          </Link>
        </div>

        <button
          type="submit"
          className="auth-submit"
          disabled={loading || waiting}
        >
          {loading ? "ĐANG ĐĂNG NHẬP..." : "ĐĂNG NHẬP"}
        </button>

        <p className="auth-terms">
          Bằng việc đăng nhập, bạn đồng ý với các chính sách của EVA.
        </p>
      </form>
    <SocialLogin />
    </AuthLayout>
  );
  
};

export default Login;

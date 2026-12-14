/**
 * [File]: Register.tsx
 * [Khu vực]: Trang Xác thực
 * [Mô tả]: Trang đăng ký tài khoản mới kèm kiểm tra mật khẩu >= 8 ký tự và xác nhận khớp
 * [Hàm / Thành phần chính]: Register, navigate, handleSubmit, error
 */

import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import AuthLayout from "../components/auth/AuthLayout";
import { useAuth } from "../contexts/useAuth";

const Register = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [hoTen, setHoTen] = useState("");
  const [email, setEmail] = useState(
    () => (location.state as { email?: string } | null)?.email || ""
  );
  const [soDienThoai, setSoDienThoai] = useState("");
  const [matKhau, setMatKhau] = useState("");
  const [xacNhanMatKhau, setXacNhanMatKhau] = useState("");

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (matKhau.length < 8) {
      setError("Mật khẩu phải có ít nhất 8 ký tự.");
      return;
    }

    if (matKhau !== xacNhanMatKhau) {
      setError("Mật khẩu xác nhận không khớp.");
      return;
    }

    setLoading(true);

    try {
      await register({
        ho_ten: hoTen,
        email,
        mat_khau: matKhau,
        so_dien_thoai: soDienThoai.trim() || undefined,
      });

      navigate("/login", {
        state: { message: "Đăng ký thành công! Hãy đăng nhập để tiếp tục." },
      });
    } catch (err) {
      const error = err as {
        response?: { data?: { message?: string } };
        message?: string;
      };

      setError(
        error.response?.data?.message ||
        error.message ||
        "Đăng ký thất bại. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Tạo tài khoản"
      subtitle="Tham gia EVA và khám phá phong cách dành riêng cho bạn."
      footerText="Đã có tài khoản?"
      footerLink="/login"
      footerLinkText="Đăng nhập"
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        {error && <div className="auth-error">{error}</div>}

        <div className="auth-field">
          <label htmlFor="register-name">Họ và tên</label>
          <input
            id="register-name"
            type="text"
            placeholder="Nhập họ và tên"
            value={hoTen}
            onChange={(e) => setHoTen(e.target.value)}
            required
            autoComplete="name"
          />
        </div>

        <div className="auth-field">
          <label htmlFor="register-email">Email</label>
          <input
            id="register-email"
            type="email"
            placeholder="Nhập địa chỉ email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </div>

        <div className="auth-field">
          <label htmlFor="register-phone">
            Số điện thoại <span>(Không bắt buộc)</span>
          </label>
          <input
            id="register-phone"
            type="tel"
            placeholder="Nhập số điện thoại"
            value={soDienThoai}
            onChange={(e) => setSoDienThoai(e.target.value)}
            autoComplete="tel"
          />
        </div>

        <div className="auth-field">
          <label htmlFor="register-password">Mật khẩu</label>
          <input
            id="register-password"
            type="password"
            placeholder="Tối thiểu 8 ký tự"
            value={matKhau}
            onChange={(e) => setMatKhau(e.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
          />
        </div>

        <div className="auth-field">
          <label htmlFor="register-confirm-password">
            Xác nhận mật khẩu
          </label>
          <input
            id="register-confirm-password"
            type="password"
            placeholder="Nhập lại mật khẩu"
            value={xacNhanMatKhau}
            onChange={(e) => setXacNhanMatKhau(e.target.value)}
            required
            autoComplete="new-password"
          />
        </div>

        <button
          type="submit"
          className="auth-submit"
          disabled={loading}
        >
          {loading ? "ĐANG TẠO TÀI KHOẢN..." : "ĐĂNG KÝ"}
        </button>

        <p className="auth-terms">
          Bằng việc đăng ký, bạn đồng ý với các chính sách của EVA.
        </p>
      </form>
    </AuthLayout>
  );
};

export default Register;

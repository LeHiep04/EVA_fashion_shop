
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import AuthLayout from "../components/auth/AuthLayout";
import { useAuth } from "../contexts/useAuth";
import { useAuthRequest } from "../hooks/useAuthRequest";
import { isNewPassword } from "../utils/authPassword";

const Register = () => {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [hoTen, setHoTen] = useState("");
  const [email, setEmail] = useState("");
  const [soDienThoai, setSoDienThoai] = useState("");
  const [matKhau, setMatKhau] = useState("");
  const [xacNhanMatKhau, setXacNhanMatKhau] = useState("");

  const [validationError, setValidationError] = useState("");
  const { run, error, loading, waiting } = useAuthRequest();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || waiting) return;
    setValidationError("");

    if (!isNewPassword(matKhau)) {
      setValidationError("Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.");
      return;
    }

    if (matKhau !== xacNhanMatKhau) {
      setValidationError("Mật khẩu xác nhận không khớp.");
      return;
    }

    await run(async () => {
      await register({
        ho_ten: hoTen,
        email,
        mat_khau: matKhau,
        so_dien_thoai: soDienThoai.trim() || undefined,
      });

      navigate("/login", {
        state: { message: "Đã tiếp nhận yêu cầu. Vui lòng thử đăng nhập hoặc kiểm tra lại thông tin." },
      });
    }, "Đăng ký thất bại. Vui lòng thử lại.");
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
        {(validationError || error) && <div className="auth-error" role="alert">{validationError || error}</div>}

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
          disabled={loading || waiting}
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

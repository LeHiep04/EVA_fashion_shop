import { Navigate, useNavigate } from "react-router-dom";
import AuthLayout from "../components/auth/AuthLayout";
import { useAuth } from "../contexts/useAuth";
import "../components/auth/mfa.css";

export default function MfaRecoveryCodes() {
  const { recoveryCodes, clearRecoveryCodes } = useAuth();
  const navigate = useNavigate();
  if (!recoveryCodes) return <Navigate to="/login" replace />;

  function download() {
    if (!recoveryCodes) return;
    const blob = new Blob(["EVA Fashion · Mã khôi phục Admin\n\n", recoveryCodes.join("\n"), "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "eva-admin-recovery-codes.txt";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <AuthLayout title="Mã khôi phục" subtitle="Lưu các mã này ở nơi an toàn, tách khỏi thiết bị xác thực."
    footerText="" footerLink="/login" footerLinkText="">
    <p className="mfa-note">Mỗi mã dùng một lần. Bộ mã chỉ hiển thị trên màn hình này.</p>
    <ul className="mfa-code-list">{recoveryCodes.map(code => <li key={code}><code>{code}</code></li>)}</ul>
    <div className="mfa-actions mfa-actions-end">
      <button type="button" onClick={download}>Tải mã khôi phục</button>
      <button type="button" className="auth-submit" onClick={() => {
        clearRecoveryCodes();
        navigate("/login", { replace: true });
      }}>Tiếp tục đăng nhập</button>
    </div>
  </AuthLayout>;
}

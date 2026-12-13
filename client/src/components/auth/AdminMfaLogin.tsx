import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import { MfaForm, MfaSetup } from "./MfaForm";
import { useAuth } from "../../contexts/useAuth";
import { recoverAdminMfa, startMfaEnrollment, verifyAdminMfa, type AdminLoginChallenge, type MfaEnrollment } from "../../services/authService";

export default function AdminMfaLogin({ proof, restart }: { proof: AdminLoginChallenge; restart: () => void }) {
  const [method, setMethod] = useState<"otp" | "grant" | "recovery">(proof.flow === "verify" ? "otp" : "grant");
  const [enrollment, setEnrollment] = useState<MfaEnrollment>();
  const [deadline] = useState(() => Date.now() + proof.expiresIn * 1000);
  const { acceptAdmin, showRecoveryCodes } = useAuth();
  const navigate = useNavigate();
  const title = enrollment || method === "grant" ? "Thiết lập xác thực Admin"
    : method === "recovery" ? "Khôi phục tài khoản Admin" : "Xác thực hai bước";

  async function submit(value: string) {
    if (method === "otp") {
      acceptAdmin(await verifyAdminMfa(proof.challenge, value));
      navigate("/admin", { replace: true });
    } else if (method === "grant") {
      setEnrollment(await startMfaEnrollment(proof.challenge, value));
    } else setEnrollment(await recoverAdminMfa(proof.challenge, value));
  }

  return (
    <AuthLayout title={title} subtitle={enrollment ? "Kết nối thiết bị xác thực với EVA Fashion."
      : method === "grant" ? "Liên hệ người vận hành đã xác minh để nhận mã thiết lập."
        : method === "recovery" ? "Dùng một mã khôi phục để đăng ký thiết bị mới." : "Nhập mã đang hiển thị trong ứng dụng xác thực."}
      footerText="" footerLink="/login" footerLinkText="">
      {enrollment ? <MfaSetup enrollment={enrollment} onConfirmed={codes => {
        showRecoveryCodes(codes);
        navigate("/mfa/recovery-codes", { replace: true });
      }} /> : <MfaForm key={method} kind={method} expiresAt={deadline}
        submit={method === "otp" ? "Xác thực và đăng nhập" : "Tiếp tục thiết lập"} onSubmit={submit} />}
      <div className="mfa-actions">
        {!enrollment && proof.canRecover && method !== "recovery" &&
          <button type="button" onClick={() => setMethod("recovery")}>Dùng mã khôi phục</button>}
        {!enrollment && method === "recovery" &&
          <button type="button" onClick={() => setMethod(proof.flow === "verify" ? "otp" : "grant")}>Quay lại bước xác thực</button>}
        <button type="button" onClick={restart}>Quay lại đăng nhập</button>
      </div>
    </AuthLayout>
  );
}

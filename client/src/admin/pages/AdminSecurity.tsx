import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { MfaForm, MfaSetup } from "../../components/auth/MfaForm";
import { useAuth } from "../../contexts/useAuth";
import { beginMfaManagement, regenerateMfaCodes, rotateMfaDevice,
  type MfaChallenge, type MfaEnrollment, type MfaManagementAction } from "../../services/authService";

export default function AdminSecurity() {
  const [action, setAction] = useState<MfaManagementAction>();
  const [proof, setProof] = useState<MfaChallenge>();
  const [enrollment, setEnrollment] = useState<MfaEnrollment>();
  const { showRecoveryCodes } = useAuth();
  const navigate = useNavigate();
  const title = action === "rotate" ? "Đổi thiết bị xác thực" : "Cấp lại mã khôi phục";

  function finish(codes: string[]) {
    showRecoveryCodes(codes);

    navigate("/mfa/recovery-codes", {
      replace: true,
    });
  }

  function cancel() {
    setAction(undefined);
    setProof(undefined);
    setEnrollment(undefined);
  }

  return <section className="mfa-security">
    <h1>Bảo mật tài khoản</h1>
    <p>Quản lý thiết bị xác thực và mã khôi phục của tài khoản Admin.</p>
    {!action ? <div className="mfa-security-grid">
      <article><h2>Thiết bị xác thực</h2><p>Giữ thiết bị hiện tại cho đến khi xác nhận thiết bị mới.</p>
        <button className="auth-submit" type="button" onClick={() => setAction("rotate")}>Đổi thiết bị xác thực</button></article>
      <article><h2>Mã khôi phục</h2><p>Cấp lại bộ mã sẽ thu hồi các mã đang có và yêu cầu đăng nhập lại.</p>
        <button className="auth-submit" type="button" onClick={() => setAction("recoveryCodes")}>Cấp lại mã khôi phục</button></article>
    </div> : <article className="mfa-security-form">
      <h2>{title}</h2>
      {enrollment ? <MfaSetup enrollment={enrollment} onConfirmed={finish} />
        : proof ? <MfaForm key={proof.challenge} kind="otp" submit="Xác nhận ứng dụng hiện tại"
          expiresIn={proof.expiresIn} onSubmit={async code => {
            if (action === "rotate") setEnrollment(await rotateMfaDevice(proof.challenge, code));
            else finish((await regenerateMfaCodes(proof.challenge, code)).recoveryCodes);
          }} />
          : <MfaForm kind="password" submit="Tiếp tục" onSubmit={async password => setProof(await beginMfaManagement(action, password))} />}
      <div className="mfa-actions"><button type="button" onClick={cancel}>Hủy thao tác</button></div>
    </article>}
  </section>;
}

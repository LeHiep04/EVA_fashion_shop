import { useEffect, useId, useState, type FormEvent } from "react";
import { useAuthRequest } from "../../hooks/useAuthRequest";
import { confirmMfaEnrollment, type MfaEnrollment } from "../../services/authService";
import "./mfa.css";

type Field = "otp" | "grant" | "recovery" | "password";
const fields = {
  otp: { label: "Mã xác thực 6 chữ số", pattern: "[0-9]{6}", maxLength: 6 },
  grant: { label: "Mã thiết lập do vận hành cấp", pattern: "[A-Za-z0-9_\\-]{43}", maxLength: 43 },
  recovery: { label: "Mã khôi phục", maxLength: 48 },
  password: { label: "Mật khẩu hiện tại", maxLength: 1024 },
};

type Props = {
  kind: Field;
  submit: string;
  expiresIn?: number;
  expiresAt?: number;
  onSubmit: (value: string) => Promise<void>;
};

export function MfaForm({ kind, submit, expiresIn, expiresAt, onSubmit }: Props) {
  const id = useId();
  const field = fields[kind];
  const { error, loading, waiting, run } = useAuthRequest();
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (expiresIn === undefined && expiresAt === undefined) return;
    const delay = expiresAt === undefined ? (expiresIn ?? 0) * 1000 : Math.max(0, expiresAt - Date.now());
    const timer = window.setTimeout(() => setExpired(true), delay);
    return () => window.clearTimeout(timer);
  }, [expiresIn, expiresAt]);

  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (expired) return;
    const form = event.currentTarget;
    void run(async () => {
      const value = String(new FormData(form).get("proof") ?? "");
      form.reset();
      await onSubmit(value);
    }, "Không thể hoàn tất xác thực. Vui lòng thử lại hoặc liên hệ vận hành.");
  };

  return (
    <form className="auth-form mfa-form" onSubmit={send}>
      {expired ? <p className="auth-error" role="alert">Phiên xác thực đã hết hạn. Vui lòng bắt đầu lại.</p>
        : error && <p className="auth-error" role="alert">{error}</p>}
      <div className="auth-field">
        <label htmlFor={id}>{field.label}</label>
        <input id={id} name="proof" required type={kind === "password" || kind === "grant" ? "password" : "text"}
          autoComplete={kind === "otp" ? "one-time-code" : kind === "password" ? "current-password" : "off"}
          autoCapitalize="off" spellCheck={false} inputMode={kind === "otp" ? "numeric" : "text"}
          pattern={"pattern" in field ? field.pattern : undefined} maxLength={field.maxLength} />
      </div>
      <button type="submit" className="auth-submit" disabled={loading || waiting || expired}>
        {loading ? "Đang xác thực…" : submit}
      </button>
    </form>
  );
}

export function MfaSetup({ enrollment, onConfirmed }: { enrollment: MfaEnrollment; onConfirmed: (codes: string[]) => void }) {
  return (
    <div className="mfa-setup">
      <p>Trong Google Authenticator hoặc Microsoft Authenticator, thêm tài khoản rồi quét mã QR bên dưới. Với Microsoft Authenticator, chọn Tài khoản khác.</p>
      {/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(enrollment.qr) &&
        <img className="mfa-qr" src={enrollment.qr} width={256} height={256} alt="Mã QR thiết lập ứng dụng xác thực" />}
      <details className="mfa-manual">
        <summary>Nhập khóa thiết lập thủ công</summary>
        <p>Chọn mã theo thời gian (TOTP), 6 chữ số, chu kỳ 30 giây.</p>
        <code>{enrollment.setupKey}</code>
      </details>
      <MfaForm kind="otp" submit="Xác nhận thiết bị" expiresIn={enrollment.expiresIn} onSubmit={async code => {
        const result = await confirmMfaEnrollment(enrollment.challenge, code);
        onConfirmed(result.recoveryCodes);
      }} />
    </div>
  );
}

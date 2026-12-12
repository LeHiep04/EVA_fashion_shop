import { useState } from "react";
import { Check, Copy, FlaskConical, ImageOff, Landmark, QrCode, Smartphone } from "lucide-react";
import type { PaymentSnapshot } from "../../types/payment";

export default function BankTransferInstructions({ instructions, amount }: {
  instructions: NonNullable<PaymentSnapshot["instructions"]>;
  amount: string;
}) {
  const [failed, setFailed] = useState(false);
  const [feedback, setFeedback] = useState<{ label: string; copied: boolean }>();
  const qrImage = instructions.live && !failed ? instructions.image : null;
  const fields = [
    { label: "Số tài khoản", value: instructions.account, display: instructions.account },
    { label: "Số tiền", value: amount, display: `${BigInt(amount).toLocaleString("vi-VN")} ₫` },
    { label: "Nội dung chuyển khoản", value: instructions.content, display: instructions.content, memo: true },
  ];

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback({ label, copied: true });
    } catch {
      setFeedback({ label, copied: false });
    }
  }

  return (
    <div className="vietqr-instructions">
      <section className="vietqr-scan" aria-labelledby="vietqr-scan-title">
        <h2 className="vietqr-section-heading" id="vietqr-scan-title">
          <QrCode aria-hidden="true" size={22} />
          Mã VietQR
        </h2>
        {qrImage ? (
          <>
            <div className="vietqr-code-frame">
              <img
                src={qrImage}
                referrerPolicy="no-referrer"
                alt="Mã VietQR thanh toán đơn hàng"
                onError={() => setFailed(true)}
              />
            </div>
            <p className="vietqr-scan-guide">
              <Smartphone aria-hidden="true" size={19} />
              <span>Mở ứng dụng ngân hàng, chọn <strong>Quét QR</strong> và hướng camera vào mã.</span>
            </p>
          </>
        ) : instructions.live ? (
          <div className="vietqr-code-frame vietqr-code-message" role="status">
            <ImageOff aria-hidden="true" size={30} />
            <strong>Không tải được ảnh QR</strong>
            <p>Bạn có thể sao chép thông tin chuyển khoản để nhập trong ứng dụng ngân hàng.</p>
          </div>
        ) : (
          <div className="vietqr-code-frame vietqr-code-message">
            <FlaskConical aria-hidden="true" size={30} />
            <strong>Chế độ thử nghiệm</strong>
            <p>Dữ liệu thử nghiệm. Vui lòng không chuyển tiền.</p>
          </div>
        )}
      </section>

      <section className="vietqr-transfer" aria-labelledby="vietqr-transfer-title">
        <h2 className="vietqr-section-heading" id="vietqr-transfer-title">
          <Landmark aria-hidden="true" size={22} />
          Thông tin chuyển khoản
        </h2>
        <dl className="vietqr-fields">
          <div className="vietqr-field">
            <dt>Ngân hàng</dt>
            <dd>{instructions.bank}</dd>
          </div>
          {instructions.beneficiary && (
            <div className="vietqr-field">
              <dt>Chủ tài khoản</dt>
              <dd>{instructions.beneficiary}</dd>
            </div>
          )}
          {fields.map(({ label, display, value, memo }) => {
            const copied = feedback?.label === label && feedback.copied;
            return (
              <div className={memo ? "vietqr-field vietqr-field--memo" : "vietqr-field"} key={label}>
                <dt>{label}</dt>
                <dd>
                  <span>{display}</span>
                  {instructions.live && (
                    <button
                      className="vietqr-copy"
                      type="button"
                      aria-label={`Sao chép ${label.toLowerCase()}`}
                      onClick={() => void copy(label, value)}
                    >
                      {copied ? <Check aria-hidden="true" size={16} /> : <Copy aria-hidden="true" size={16} />}
                      {copied ? "Đã chép" : "Sao chép"}
                    </button>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
        <p className="vietqr-copy-feedback" role="status">
          {feedback && (feedback.copied
            ? `Đã sao chép ${feedback.label.toLowerCase()}.`
            : "Không thể sao chép tự động. Hãy chọn và sao chép thông tin hiển thị.")}
        </p>
      </section>
    </div>
  );
}

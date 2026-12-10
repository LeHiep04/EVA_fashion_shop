import { useState } from "react";
import type { PaymentSnapshot } from "../../types/payment";

export default function BankTransferInstructions({ instructions, amount }: {
  instructions: NonNullable<PaymentSnapshot["instructions"]>; amount: string;
}) {
  const [failed, setFailed] = useState(false);
  const [feedback, setFeedback] = useState("");
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setFeedback("Đã sao chép."); }
    catch { setFeedback("Không thể sao chép tự động. Hãy chọn và sao chép thông tin hiển thị."); }
  }
  return <div className="vietqr-instructions">
    {instructions.live && instructions.image && !failed
      ? <img src={instructions.image} referrerPolicy="no-referrer" alt="Mã VietQR thanh toán đơn hàng" onError={() => setFailed(true)} />
      : <p>{instructions.live ? "Ảnh QR chưa tải được. Bạn có thể sao chép các thông tin bên cạnh." : "Dữ liệu thử nghiệm. Không chuyển tiền."}</p>}
    <div>
      {instructions.live && <p>Quét mã bằng ứng dụng ngân hàng hoặc dùng thông tin dưới đây.</p>}
      <dl>
        <dt>Ngân hàng</dt><dd>{instructions.bank}</dd>
        {instructions.beneficiary && <><dt>Chủ tài khoản</dt><dd>{instructions.beneficiary}</dd></>}
        {[["Số tài khoản", instructions.account], ["Số tiền", amount], ["Nội dung chuyển khoản", instructions.content]].map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd><span>{value}</span>
            {instructions.live && <button type="button" aria-label={`Sao chép ${label}`} onClick={() => void copy(value)}>Sao chép</button>}</dd></div>)}
      </dl>
      <p role="status">{feedback}</p>
    </div>
  </div>;
}

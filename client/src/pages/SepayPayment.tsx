import { Link, useParams } from "react-router-dom";
import BankTransferInstructions from "../components/checkout/BankTransferInstructions";
import { usePaymentStatus } from "../hooks/usePaymentStatus";
import { isPaymentId } from "../services/paymentService";
import "../styles/sepay-payment.css";

const labels: Record<string, string> = {
  PAYABLE: "Chờ thanh toán", EXPIRING: "Đã hết thời gian chuyển khoản", EXPIRED: "Yêu cầu thanh toán đã hết hạn",
  PAID: "Thanh toán thành công", CANCELLED: "Đơn hàng đã hủy",
  UNDER_REVIEW: "Giao dịch đang được đối soát", PAYMENT_UNAVAILABLE: "Hướng dẫn chuyển khoản chưa khả dụng",
};

function Payment({ id }: { id: string }) {
  const { snapshot, seconds, error, retry } = usePaymentStatus(id);
  const state = snapshot?.state === "PAYABLE" && seconds === 0 ? "EXPIRING" : snapshot?.state;
  const remaining = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return <main className="vietqr-payment">
    <p className="vietqr-order">Đơn hàng #{id}</p>
    <h1>{state ? labels[state] : "Thanh toán chuyển khoản"}</h1>
    <div aria-live="polite">
      {error ? <p role="alert">{error}</p> : !snapshot && <p>Đang tải yêu cầu thanh toán…</p>}
      {snapshot && <p className="vietqr-total">{BigInt(snapshot.amount).toLocaleString("vi-VN")} ₫</p>}
      {state === "PAID" && <p>Đơn hàng đang chờ cửa hàng xác nhận.</p>}
      {state === "EXPIRING" && <p>Vui lòng dừng chuyển khoản. Trạng thái đơn sẽ được cập nhật từ hệ thống.</p>}
      {state === "UNDER_REVIEW" && <p>Vui lòng chờ kết quả xác minh giao dịch.</p>}
    </div>
    {!error && state === "PAYABLE" && snapshot?.instructions &&
      <><p className="vietqr-time">Thời gian còn lại <strong>{remaining}</strong></p>
        <BankTransferInstructions key={snapshot.requestId + snapshot.instructions.image} instructions={snapshot.instructions} amount={snapshot.amount} /></>}
    <div className="vietqr-actions">
      {state !== "PAID" && <button type="button" onClick={retry}>Kiểm tra lại</button>}
      <Link to="/my-orders">Lịch sử đơn hàng</Link>
    </div>
  </main>;
}

export default function SepayPayment() {
  const { id } = useParams();
  return isPaymentId(id) ? <Payment key={id} id={id} /> : <main className="vietqr-payment"><p>Mã đơn hàng không hợp lệ.</p></main>;
}

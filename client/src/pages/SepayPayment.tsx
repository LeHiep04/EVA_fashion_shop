import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, ClipboardList, Clock3,
  CreditCard, LoaderCircle, ReceiptText, RefreshCw, ShieldCheck, TimerOff, XCircle,
} from "lucide-react";
import BankTransferInstructions from "../components/checkout/BankTransferInstructions";
import { usePaymentStatus } from "../hooks/usePaymentStatus";
import { isPaymentId } from "../services/paymentService";
import type { PaymentSnapshot } from "../types/payment";
import { getOrderStatusLabel } from "../utils/orderStatus";
import "../styles/sepay-payment.css";

const paymentWindowSeconds = 15 * 60;
const formatAmount = (amount: string) => `${BigInt(amount).toLocaleString("vi-VN")} ₫`;

const messages = {
  CHECKING: {
    title: "Đang kiểm tra thanh toán",
    description: "Đang lấy trạng thái mới nhất của yêu cầu thanh toán.",
    Icon: LoaderCircle,
  },
  ERROR: {
    title: "Không tải được thông tin thanh toán",
    description: "Vui lòng kiểm tra lại để lấy trạng thái mới nhất của đơn hàng.",
    Icon: CircleAlert,
  },
  EXPIRING: {
    title: "Đã hết thời gian chuyển khoản",
    description: "Vui lòng dừng chuyển khoản. EVA đang chờ trạng thái cuối cùng của yêu cầu thanh toán.",
    Icon: TimerOff,
  },
  EXPIRED: {
    title: "Yêu cầu thanh toán đã hết hạn",
    description: "Vui lòng không chuyển tiền theo yêu cầu này. Nếu đã chuyển khoản, hãy liên hệ EVA để được đối soát.",
    Icon: TimerOff,
  },
  FAILED: {
    title: "Thanh toán thất bại",
    description: "Xem chi tiết đơn hàng hoặc liên hệ EVA nếu tài khoản của bạn đã bị trừ tiền.",
    Icon: XCircle,
  },
  CANCELLED: {
    title: "Đơn hàng đã hủy",
    description: "Yêu cầu thanh toán đã đóng. Vui lòng không chuyển khoản cho đơn hàng này.",
    Icon: XCircle,
  },
  UNDER_REVIEW: {
    title: "Giao dịch đang được đối soát",
    description: "Vui lòng chờ EVA xác minh giao dịch và không chuyển khoản thêm.",
    Icon: ClipboardList,
  },
  UNAVAILABLE: {
    title: "Hướng dẫn chuyển khoản chưa khả dụng",
    description: "Vui lòng kiểm tra lại hoặc xem chi tiết đơn hàng để biết trạng thái hiện tại.",
    Icon: CreditCard,
  },
  INVALID: {
    title: "Mã đơn hàng không hợp lệ",
    description: "Chọn một đơn hàng trong lịch sử để xem thông tin thanh toán.",
    Icon: ReceiptText,
  },
};

type Message = keyof typeof messages;

function SepayCredit() {
  return <p className="vietqr-credit"><ShieldCheck aria-hidden="true" size={18} /> Thanh toán qua SePay</p>;
}

function CheckPaymentButton({ checking, retry }: { checking: boolean; retry: () => void }) {
  return (
    <button className="vietqr-button vietqr-button--primary" type="button" onClick={retry} disabled={checking} aria-busy={checking}>
      {checking
        ? <LoaderCircle className="vietqr-spinner" aria-hidden="true" size={18} />
        : <RefreshCw aria-hidden="true" size={18} />}
      {checking ? "Đang kiểm tra…" : "Kiểm tra thanh toán"}
    </button>
  );
}

function PaymentSuccess({ snapshot }: { snapshot: PaymentSnapshot }) {
  return (
    <article className="vietqr-result vietqr-result--success" aria-labelledby="vietqr-title">
      <div className="vietqr-result-icon"><CheckCircle2 aria-hidden="true" size={43} strokeWidth={1.65} /></div>
      <p className="vietqr-eyebrow">EVA FASHION</p>
      <h1 id="vietqr-title" aria-live="polite">Thanh toán thành công!</h1>
      <div className="vietqr-success-total">
        <p>Số tiền đã thanh toán</p>
        <strong>{formatAmount(snapshot.amount)}</strong>
      </div>
      <p className="vietqr-result-description">Cảm ơn bạn đã mua sắm cùng EVA Fashion.</p>

      <dl className="vietqr-receipt">
        <div><dt>Mã đơn hàng</dt><dd>#{snapshot.orderId}</dd></div>
        <div><dt>Phương thức</dt><dd>VietQR</dd></div>
        <div>
          <dt>Trạng thái thanh toán</dt>
          <dd><span className="vietqr-paid-label"><CheckCircle2 aria-hidden="true" size={16} /> Đã thanh toán</span></dd>
        </div>
        <div><dt>Trạng thái đơn hàng</dt><dd>{getOrderStatusLabel(snapshot.orderStatus)}</dd></div>
      </dl>

      <div className="vietqr-result-actions">
        <Link className="vietqr-button vietqr-button--primary" to={`/orders/${snapshot.orderId}`}>
          Xem chi tiết đơn hàng <ArrowRight aria-hidden="true" size={18} />
        </Link>
        <Link className="vietqr-button vietqr-button--outline" to="/products">Tiếp tục mua sắm</Link>
      </div>
      <SepayCredit />
    </article>
  );
}

function PaymentMessage({ state, id, error, retry, checking = false }: {
  state: Message;
  id?: string;
  error?: string;
  retry?: () => void;
  checking?: boolean;
}) {
  const { title, description, Icon } = messages[state];
  const busy = state === "CHECKING";
  const attention = ["ERROR", "EXPIRED", "EXPIRING", "FAILED", "CANCELLED"].includes(state);

  return (
    <article className="vietqr-result" data-tone={attention ? "attention" : "neutral"} aria-labelledby="vietqr-title">
      <div className="vietqr-result-icon">
        <Icon aria-hidden="true" size={36} strokeWidth={1.65} className={busy ? "vietqr-spinner" : undefined} />
      </div>
      {id && <p className="vietqr-eyebrow">Đơn hàng #{id}</p>}
      <h1 id="vietqr-title">{title}</h1>
      <p className="vietqr-result-description" role={state === "ERROR" ? "alert" : "status"}>{error || description}</p>
      {!busy && (
        <div className="vietqr-result-actions">
          {retry && <CheckPaymentButton checking={checking} retry={retry} />}
          <Link
            className={`vietqr-button vietqr-button--${retry ? "outline" : "primary"}`}
            to={id ? `/orders/${id}` : "/my-orders"}
          >
            {id ? "Xem chi tiết đơn hàng" : "Lịch sử đơn hàng"} <ArrowRight aria-hidden="true" size={18} />
          </Link>
        </div>
      )}
      {busy && retry && (
        <div className="vietqr-result-actions"><CheckPaymentButton checking retry={retry} /></div>
      )}
    </article>
  );
}

function Payment({ id }: { id: string }) {
  const { snapshot, seconds, error, retry, checking } = usePaymentStatus(id);

  if (snapshot?.state === "PAID") return <PaymentSuccess snapshot={snapshot} />;

  if (!error && snapshot?.state === "PAYABLE" && snapshot.instructions && seconds > 0) {
    const remaining = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    return (
      <>
        <header className="vietqr-heading">
          <div>
            <p className="vietqr-eyebrow"><Clock3 aria-hidden="true" size={15} /> Chờ thanh toán</p>
            <h1 id="vietqr-title">Thanh toán VietQR</h1>
            <p className="vietqr-order"><ReceiptText aria-hidden="true" size={18} /> Đơn hàng <strong>#{snapshot.orderId}</strong></p>
          </div>
          <div className="vietqr-total">
            <p>Tổng tiền cần thanh toán</p>
            <strong>{formatAmount(snapshot.amount)}</strong>
          </div>
        </header>
        <div className="vietqr-panel">
          <div className="vietqr-timing">
            <div className="vietqr-timing-label"><Clock3 aria-hidden="true" size={20} /> Thời gian còn lại</div>
            <progress aria-label="Thời gian chuyển khoản còn lại" value={Math.min(seconds, paymentWindowSeconds)} max={paymentWindowSeconds} />
            <span className="vietqr-time" role="timer" aria-label="Thời gian còn lại">{remaining}</span>
          </div>
          <BankTransferInstructions
            key={snapshot.requestId + snapshot.instructions.image}
            instructions={snapshot.instructions}
            amount={snapshot.amount}
          />
          <div className="vietqr-panel-footer">
            <SepayCredit />
            <CheckPaymentButton checking={checking} retry={retry} />
          </div>
        </div>
      </>
    );
  }

  const state = snapshot?.state;
  if (checking && (!snapshot || error || state === "PAYABLE")) {
    return <PaymentMessage state="CHECKING" id={id} retry={snapshot || error ? retry : undefined} />;
  }
  if (error) return <PaymentMessage state="ERROR" id={id} error={error} retry={retry} />;
  if (state === "EXPIRED" || state === "CANCELLED") return <PaymentMessage state={state} id={id} />;
  if (state === "EXPIRING" || state === "PAYABLE") {
    return <PaymentMessage state="EXPIRING" id={id} retry={retry} checking={checking} />;
  }
  if (state === "UNDER_REVIEW") {
    return <PaymentMessage state={state} id={id} retry={retry} checking={checking} />;
  }
  if (snapshot?.paymentStatus === "FAILED") return <PaymentMessage state="FAILED" id={id} />;
  return <PaymentMessage state="UNAVAILABLE" id={id} retry={retry} checking={checking} />;
}

export default function SepayPayment() {
  const { id } = useParams();
  return (
    <section className="vietqr-payment" aria-labelledby="vietqr-title">
      <div className="vietqr-container">
        <Link className="vietqr-back" to="/my-orders"><ArrowLeft aria-hidden="true" size={18} /> Lịch sử đơn hàng</Link>
        {isPaymentId(id) ? <Payment key={id} id={id} /> : <PaymentMessage state="INVALID" />}
      </div>
    </section>
  );
}

import { Truck } from "lucide-react";
import type { CheckoutShippingState } from "../../hooks/useCheckoutShippingQuote";
import { formatShippingEta } from "../../utils/shippingEta";
import "../../styles/checkout-shipping.css";

interface Props {
  state: CheckoutShippingState;
  ready: boolean;
  hasAddress: boolean;
  needsAddressUpdate: boolean;
  held: boolean;
  submitting: boolean;
  onRetry: () => void;
  onRecheckAvailability: () => void;
}

export default function CheckoutShippingPanel({
  state, ready, hasAddress, needsAddressUpdate, held, submitting, onRetry, onRecheckAvailability,
}: Props) {
  if (held) return null;
  if (!ready) return (
    <section className="checkout-shipping-panel" role="alert">
      <p>Vận chuyển GHN chưa sẵn sàng. Hiện chưa thể đặt hàng.</p>
      <button type="button" onClick={onRecheckAvailability}>Kiểm tra lại</button>
    </section>
  );
  if (state.status === "ready") {
    const eta = formatShippingEta(state.data.shipping_quote);
    return (
      <section className="checkout-shipping-panel" aria-label="Báo giá vận chuyển" aria-live="polite">
        <div className="checkout-shipping-heading"><Truck size={18} /><strong>Giao Hàng Nhanh (GHN)</strong></div>
        <p>Dịch vụ hàng nhẹ</p>
        {eta && <p>Dự kiến giao <strong>{eta}</strong></p>}
        <button type="button" disabled={submitting} onClick={onRetry}>Cập nhật báo giá</button>
      </section>
    );
  }
  if (state.status === "error" || state.status === "expired") return (
    <section className="checkout-shipping-panel" role="alert">
      <p>{state.status === "expired" ? "Báo giá vận chuyển đã hết hạn. Vui lòng cập nhật phí vận chuyển." : state.message}</p>
      <button type="button" disabled={submitting} onClick={onRetry}>
        {state.status === "expired" ? "Cập nhật báo giá" : "Thử lại báo giá"}
      </button>
    </section>
  );
  const message = !hasAddress ? "Chọn địa chỉ giao hàng để tính phí."
    : needsAddressUpdate ? "Cập nhật địa chỉ nhận hàng để lấy báo giá GHN."
      : state.status === "loading" ? "Đang tính phí vận chuyển…"
        : "Đang chờ kiểm tra giỏ hàng trước khi tính phí vận chuyển.";
  return <div className="checkout-shipping-panel" role="status">{message}</div>;
}

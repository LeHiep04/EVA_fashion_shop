
import { ArrowRight, ShieldCheck, Truck } from "lucide-react";
import { formatPrice } from "../../services/productService";
import { useNavigate } from "react-router-dom";
import type { ReactNode } from "react";
import { flashSaleShortageMessage, type CartPricing } from "../../services/voucherService";
import FreeShippingNotice from "../common/FreeShippingNotice";

interface CartSummaryProps {
  totalItems: number;
  pricing?: CartPricing;
  voucherEntry: ReactNode;
  pricingStatus?: string;
  onRetry?: () => void;
}

function CartSummary({
  totalItems,
  pricing,
  voucherEntry,
  pricingStatus,
  onRetry,
}: CartSummaryProps) {
  const navigate = useNavigate();
  const freeShipping = pricing?.free_shipping;

  return (
    <aside className="cart-summary">
      <div className="cart-summary-heading">
        <span>ĐƠN HÀNG CỦA BẠN</span>
        <h2>Thông tin đơn hàng</h2>
      </div>

      <div className="cart-summary-row">
        <span>Tạm tính ({totalItems} sản phẩm)</span>
        <strong>{pricing ? formatPrice(pricing.tam_tinh) : "—"}</strong>
      </div>

      {voucherEntry}
      {pricing?.tien_giam ? <div className="cart-summary-row">
        <span>Tiền giảm từ voucher</span>
        <strong>−{formatPrice(pricing.tien_giam)}</strong>
      </div> : null}
      {freeShipping && freeShipping.remaining > 0 && <FreeShippingNotice {...freeShipping} />}
      <div className="cart-summary-row">
        <span>Phí vận chuyển</span>
        <span className="cart-shipping-note">
          {freeShipping?.remaining === 0 ? "Miễn phí vận chuyển" : "Tính khi thanh toán"}
        </span>
      </div>

      <div className="cart-summary-total">
        <span>Tổng tạm tính</span>
        <strong>{pricing ? formatPrice(pricing.tong_tien) : "—"}</strong>
      </div>

      <p className="cart-vat-note">
        Phí vận chuyển được xác nhận theo địa chỉ ở bước thanh toán.
      </p>
      {pricingStatus && <p role={onRetry ? "alert" : "status"} className="cart-vat-note">{pricingStatus}</p>}
      {pricing?.flash_sale_shortages.map((shortage) => (
        <p key={shortage.ma_flash_sale} className="cart-vat-note" role="status">
          {flashSaleShortageMessage(shortage)}
        </p>
      ))}
      {onRetry && <button type="button" className="cart-back-shopping" onClick={onRetry}>Kiểm tra lại</button>}

      <button
        type="button"
        className="cart-checkout-button"
        onClick={() => navigate("/checkout")}
        disabled={Boolean(pricingStatus)}
      >
        TIẾN HÀNH THANH TOÁN
        <ArrowRight size={17} />
      </button>

      <div className="cart-policy">
        <div>
          <Truck size={18} />
          <span>Giao hàng toàn quốc</span>
        </div>

        <div>
          <ShieldCheck size={18} />
          <span>Thanh toán an toàn</span>
        </div>
      </div>
    </aside>
  );
}

export default CartSummary;

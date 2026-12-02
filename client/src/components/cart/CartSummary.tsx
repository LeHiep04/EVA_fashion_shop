
import { ArrowRight, ShieldCheck, Truck } from "lucide-react";
import { formatPrice } from "../../services/productService";
import { useNavigate } from "react-router-dom";
import { flashSaleShortageMessage, type FlashSaleShortage } from "../../services/voucherService";

interface CartSummaryProps {
  totalItems: number;
  totalPrice?: number;
  shortages?: FlashSaleShortage[];
  pricingStatus?: string;
  onRetry?: () => void;
}

function CartSummary({
  totalItems,
  totalPrice,
  shortages,
  pricingStatus,
  onRetry,
}: CartSummaryProps) {
  const navigate = useNavigate();
  const shownTotal = totalPrice == null ? "—" : formatPrice(totalPrice);

  return (
    <aside className="cart-summary">
      <div className="cart-summary-heading">
        <span>ĐƠN HÀNG CỦA BẠN</span>
        <h2>Thông tin đơn hàng</h2>
      </div>

      <div className="cart-summary-row">
        <span>Tạm tính ({totalItems} sản phẩm)</span>
        <strong>{shownTotal}</strong>
      </div>

      <div className="cart-summary-row">
        <span>Phí vận chuyển</span>
        <span className="cart-shipping-note">
          Tính khi thanh toán
        </span>
      </div>

      <div className="cart-summary-total">
        <span>Tổng cộng</span>
        <strong>{shownTotal}</strong>
      </div>

      <p className="cart-vat-note">
        Đã bao gồm các khoản giảm giá sản phẩm (nếu có).
      </p>
      {pricingStatus && <p role={onRetry ? "alert" : "status"} className="cart-vat-note">{pricingStatus}</p>}
      {shortages?.map((shortage) => (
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

/**
 * [File]: CartSummary.tsx
 * [Khu vực]: Component Giỏ hàng
 * [Mô tả]: Khối tóm tắt tạm tính giỏ hàng và nút chuyển sang trang Thanh toán
 * [Hàm / Thành phần chính]: CartSummary, navigate
 */

import { ArrowRight, ShieldCheck, Truck } from "lucide-react";
import { formatPrice } from "../../services/productService";
import { useNavigate } from "react-router-dom";

interface CartSummaryProps {
  totalItems: number;
  totalPrice: number;
}

function CartSummary({
  totalItems,
  totalPrice,
}: CartSummaryProps) {
  const navigate = useNavigate();

  return (
    <aside className="cart-summary">
      <div className="cart-summary-heading">
        <span>ĐƠN HÀNG CỦA BẠN</span>
        <h2>Thông tin đơn hàng</h2>
      </div>

      <div className="cart-summary-row">
        <span>Tạm tính ({totalItems} sản phẩm)</span>
        <strong>{formatPrice(totalPrice)}</strong>
      </div>

      <div className="cart-summary-row">
        <span>Phí vận chuyển</span>
        <span className="cart-shipping-note">
          Tính khi thanh toán
        </span>
      </div>

      <div className="cart-summary-total">
        <span>Tổng cộng</span>
        <strong>{formatPrice(totalPrice)}</strong>
      </div>

      <p className="cart-vat-note">
        Đã bao gồm các khoản giảm giá sản phẩm (nếu có).
      </p>

      <button
        type="button"
        className="cart-checkout-button"
        onClick={() => navigate("/checkout")}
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

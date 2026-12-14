/**
 * [File]: EmptyCart.tsx
 * [Khu vực]: Component Giỏ hàng
 * [Mô tả]: Giao diện thông báo khi giỏ hàng đang trống
 * [Hàm / Thành phần chính]: EmptyCart
 */

import { Link } from "react-router-dom";
import { ArrowRight, ShoppingBag } from "lucide-react";

function EmptyCart() {
  return (
    <main className="cart-page">
      <div className="cart-empty">
        <div className="cart-empty-icon">
          <ShoppingBag size={38} strokeWidth={1.2} />
        </div>

        <span className="cart-empty-eyebrow">
          BỘ SƯU TẬP EVA
        </span>

        <h1>Giỏ hàng đang chờ bạn</h1>

        <p>
          Có vẻ như bạn chưa chọn được món đồ nào.
          Hãy khám phá bộ sưu tập mới nhất của EVA nhé!
        </p>

        <Link to="/products" className="cart-continue-button">
          TIẾP TỤC MUA SẮM
          <ArrowRight size={17} />
        </Link>
      </div>
    </main>
  );
}

export default EmptyCart;

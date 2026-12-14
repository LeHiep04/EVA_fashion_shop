/**
 * [File]: Cart.tsx
 * [Khu vực]: Trang Khách hàng
 * [Mô tả]: Trang giỏ hàng: hiển thị danh sách món, tăng/giảm số lượng, xóa món và tóm tắt thanh toán
 * [Hàm / Thành phần chính]: Cart
 */

import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

import { useCart } from "../contexts/useCart";
import CartItem from "../components/cart/CartItem";
import CartSummary from "../components/cart/CartSummary";
import EmptyCart from "../components/cart/EmptyCart";

import "../styles/cart.css";

function Cart() {
  const {
    items,
    totalItems,
    totalPrice,
    updateQuantity,
    removeFromCart,
  } = useCart();

  if (items.length === 0) {
    return <EmptyCart />;
  }

  return (
    <main className="cart-page">
      <div className="cart-container">
        <div className="cart-breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <span>Giỏ hàng</span>
        </div>

        <header className="cart-heading">
          <span className="cart-heading-eyebrow">
           BỘ SƯU TẬP CỦA BẠN
          </span>

          <h1>GIỎ HÀNG<span>.</span></h1>

          <p>
            Bạn đang có{" "}
            <strong>{totalItems} sản phẩm</strong>{" "}
            trong giỏ hàng.
          </p>
        </header>

        <div className="cart-layout">
          <section className="cart-items-section">
            <div className="cart-section-heading">
              <h2>Sản phẩm của bạn</h2>
              <span>{items.length} mặt hàng</span>
            </div>

            <div className="cart-items">
              {items.map((item) => (
                <CartItem
                  key={item.variant.ma_bien_the}
                  item={item}
                  onUpdateQuantity={updateQuantity}
                  onRemove={removeFromCart}
                />
              ))}
            </div>

            <Link to="/products" className="cart-back-shopping">
              <ArrowLeft size={16} />
              Tiếp tục mua sắm
            </Link>
          </section>

          <CartSummary
            totalItems={totalItems}
            totalPrice={totalPrice}
          />
        </div>
      </div>
    </main>
  );
}

export default Cart;

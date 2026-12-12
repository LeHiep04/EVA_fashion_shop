
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useCallback } from "react";

import { useFlashSale } from "../hooks/useFlashSale";
import { useProductQuery } from "../hooks/useProductQuery";
import { getCartPricingError, previewCartPricing, toCheckoutItems } from "../services/voucherService";
import { useCart } from "../contexts/useCart";
import CartItem from "../components/cart/CartItem";
import CartSummary from "../components/cart/CartSummary";
import EmptyCart from "../components/cart/EmptyCart";
import VoucherEntry from "../components/common/VoucherEntry";

import "../styles/cart.css";

function Cart() {
  const { items } = useCart();
  return items.length ? <FilledCart /> : <EmptyCart />;
}

function FilledCart() {
  const {
    items,
    totalItems,
    updateQuantity,
    removeFromCart,
    voucherCode,
    setVoucherCode,
  } = useCart();

  const { quoteVersion } = useFlashSale();
  const loadPricing = useCallback((signal: AbortSignal) =>
    previewCartPricing(toCheckoutItems(items), voucherCode, signal), [items, voucherCode]);
  const { data: preview, loading, error, retry } = useProductQuery(loadPricing, getCartPricingError, quoteVersion);
  const pricing = preview?.pricing;
  const pricedItems = new Map(pricing?.chi_tiet.map((item) => [item.ma_bien_the, item]));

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
                  pricedItem={pricedItems.get(item.variant.ma_bien_the)}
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
            pricing={pricing}
            voucherEntry={<VoucherEntry code={voucherCode} voucher={pricing?.voucher} error={preview?.voucherError}
              checking={loading} onChange={code => { if (code === voucherCode) retry(); else setVoucherCode(code); }} />}
            pricingStatus={loading ? "Đang kiểm tra giá và tồn kho…" : error}
            onRetry={error ? retry : undefined}
          />
        </div>
      </div>
    </main>
  );
}

export default Cart;

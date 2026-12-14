/**
 * [File]: CartItem.tsx
 * [Khu vực]: Component Giỏ hàng
 * [Mô tả]: Hiển thị 1 dòng sản phẩm trong giỏ hàng kèm nút tăng/giảm số lượng và xóa
 * [Hàm / Thành phần chính]: CartItem, price
 */

import { Link } from "react-router-dom";
import { Minus, Plus, Trash2 } from "lucide-react";

import type { CartItem as CartItemData } from "../../contexts/cart-context";
import {
  formatPrice,
  getProductImage,
} from "../../services/productService";

interface CartItemProps {
  item: CartItemData;
  onUpdateQuantity: (variantId: number, quantity: number) => void;
  onRemove: (variantId: number) => void;
}

function CartItem({
  item,
  onUpdateQuantity,
  onRemove,
}: CartItemProps) {
  const { product, variant, quantity } = item;

  const price = Number(
    variant.gia_rieng ??
    product.gia_khuyen_mai ??
    product.gia
  );

  return (
    <article className="cart-item">
      <Link
        to={`/products/${product.ma_sp}`}
        className="cart-item-image-link"
      >
        <img
          src={getProductImage(product)}
          alt={product.ten_sp}
          className="cart-item-image"
        />
      </Link>

      <div className="cart-item-info">
        <span className="cart-item-label">BỘ SƯU TẬP EVA</span>

        <Link
          to={`/products/${product.ma_sp}`}
          className="cart-item-name"
        >
          {product.ten_sp}
        </Link>

        <div className="cart-variant-info">
          <span>Kích thước: {variant.ten_size}</span>
          <span>Màu: {variant.ten_mau}</span>
        </div>

        <div className="cart-item-price" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <strong>{formatPrice(price)}</strong>
          {product.gia_khuyen_mai !== null &&
            product.gia_khuyen_mai !== undefined &&
            Number(product.gia_khuyen_mai) < Number(product.gia) && (
              <del style={{ fontSize: "0.85rem", color: "#9ca3af", textDecoration: "line-through" }}>
                {formatPrice(product.gia)}
              </del>
            )}
        </div>

        <div className="cart-quantity">
          <button
            type="button"
            onClick={() =>
              onUpdateQuantity(
                variant.ma_bien_the,
                quantity - 1
              )
            }
            disabled={quantity <= 1}
            aria-label="Giảm số lượng"
          >
            <Minus size={14} />
          </button>

          <span>{quantity}</span>

          <button
            type="button"
            onClick={() =>
              onUpdateQuantity(
                variant.ma_bien_the,
                quantity + 1
              )
            }
            disabled={quantity >= variant.so_luong_ton}
            aria-label="Tăng số lượng"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>

      <div className="cart-item-actions">
        <strong>
          {formatPrice(price * quantity)}
        </strong>

        <button
          type="button"
          className="cart-remove-button"
          onClick={() => onRemove(variant.ma_bien_the)}
          aria-label={`Xóa ${product.ten_sp} khỏi giỏ hàng`}
          title="Xóa sản phẩm"
        >
          <Trash2 size={17} />
        </button>
      </div>
    </article>
  );
}

export default CartItem;

/**
 * [File]: useCart.ts
 * [Khu vực]: Custom Hook
 * [Mô tả]: Hook truy cập nhanh giỏ hàng từ CartContext
 * [Hàm / Thành phần chính]: useCart, context
 */
import { useContext } from "react";
import { CartContext } from "./cart-context";

export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error("useCart phải được sử dụng bên trong CartProvider");
  }

  return context;
}
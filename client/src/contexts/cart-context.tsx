/**
 * [File]: cart-context.tsx
 * [Khu vực]: Context giỏ hàng
 * [Mô tả]: Khai báo React Context cho Cart
 * [Hàm / Thành phần chính]: CartContext
 */
import { createContext } from "react";
import type { Product, ProductVariant } from "../types/product";

export interface CartItem {
  product: Product;
  variant: ProductVariant;
  quantity: number;
}

export interface CartContextType {
  items: CartItem[];
  totalItems: number;
  totalPrice: number;
  addToCart: (product: Product, variant: ProductVariant) => void;
  updateQuantity: (variantId: number, quantity: number) => void;
  removeFromCart: (variantId: number) => void;
  clearCart: () => void;
}

export const CartContext = createContext<CartContextType | undefined>(
  undefined
);
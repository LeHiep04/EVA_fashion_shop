import { createContext } from "react";
import type { Product, ProductVariant } from "../types/product";

export interface CartItem {
  product: Product;
  variant: ProductVariant;
  quantity: number;
}

export type AddToCartResult =
  | { success: true; quantity: number }
  | { success: false; message: string };

export interface CartContextType {
  items: CartItem[];
  totalItems: number;
  totalPrice: number;
  voucherCode: string;
  setVoucherCode: (code: string) => void;
  addToCart: (product: Product, variant: ProductVariant, quantity?: number) => AddToCartResult;
  updateQuantity: (variantId: number, quantity: number) => void;
  removeFromCart: (variantId: number) => void;
  clearCart: () => void;
}

export const CartContext = createContext<CartContextType | undefined>(
  undefined
);

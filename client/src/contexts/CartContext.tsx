import { useEffect, useState, type ReactNode } from "react";
import type { Product, ProductVariant } from "../types/product";
import { CartContext, type CartItem } from "./cart-context";

interface CartProviderProps {
  children: ReactNode;
}

export function CartProvider({ children }: CartProviderProps) {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const savedCart = localStorage.getItem("eva_cart");
      return savedCart ? JSON.parse(savedCart) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem("eva_cart", JSON.stringify(items));
  }, [items]);

  const addToCart = (product: Product, variant: ProductVariant) => {
    setItems((currentItems) => {
      const existingItem = currentItems.find(
        (item) => item.variant.ma_bien_the === variant.ma_bien_the
      );

      if (existingItem) {
        return currentItems.map((item) =>
          item.variant.ma_bien_the === variant.ma_bien_the
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }

      return [
        ...currentItems,
        {
          product,
          variant,
          quantity: 1,
        },
      ];
    });
  };

  const updateQuantity = (variantId: number, quantity: number) => {
    if (quantity < 1) return;

    setItems((currentItems) =>
      currentItems.map((item) =>
        item.variant.ma_bien_the === variantId
          ? { ...item, quantity }
          : item
      )
    );
  };

  const removeFromCart = (variantId: number) => {
    setItems((currentItems) =>
      currentItems.filter(
        (item) => item.variant.ma_bien_the !== variantId
      )
    );
  };

  const clearCart = () => {
    setItems([]);
  };

  const totalItems = items.reduce(
    (total, item) => total + item.quantity,
    0
  );

  const totalPrice = items.reduce((total, item) => {
    const price = Number(
      item.variant.gia_rieng ??
      item.product.gia_khuyen_mai ??
      item.product.gia
    );

    return total + price * item.quantity;
  }, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        totalItems,
        totalPrice,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}
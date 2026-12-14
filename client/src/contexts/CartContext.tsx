/**
 * [File]: CartContext.tsx
 * [Khu vực]: Context giỏ hàng
 * [Mô tả]: Quản lý giỏ hàng (thêm/sửa/xóa/tính tổng tiền), lưu localStorage('eva_cart') và đồng bộ giá mới nhất
 * [Hàm / Thành phần chính]: CartProvider, savedCart, productMap, updatedItems, serverProd, oldSale, newSale, oldPrice
 */
import { useEffect, useState, type ReactNode } from "react";
import type { Product, ProductVariant } from "../types/product";
import { CartContext, type CartItem } from "./cart-context";
import { getProducts } from "../services/productService";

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

  // Tự động đồng bộ thông tin giá mới nhất (bao gồm giá khuyến mãi / sale đang chạy) từ server
  useEffect(() => {
    let isMounted = true;
    getProducts()
      .then((serverProducts) => {
        if (!isMounted) return;
        const productMap = new Map(serverProducts.map((p) => [p.ma_sp, p]));

        setItems((currentItems) => {
          if (currentItems.length === 0) return currentItems;
          let hasChange = false;
          const updatedItems = currentItems.map((item) => {
            const serverProd = productMap.get(item.product.ma_sp);
            if (serverProd) {
              const oldSale = item.product.gia_khuyen_mai;
              const newSale = serverProd.gia_khuyen_mai;
              const oldPrice = item.product.gia;
              const newPrice = serverProd.gia;

              if (oldSale !== newSale || oldPrice !== newPrice) {
                hasChange = true;
                return {
                  ...item,
                  product: {
                    ...item.product,
                    ...serverProd,
                  },
                };
              }
            }
            return item;
          });

          return hasChange ? updatedItems : currentItems;
        });
      })
      .catch((err) => {
        console.warn("Không thể đồng bộ giá giỏ hàng từ server:", err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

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
            ? { ...item, product, quantity: item.quantity + 1 }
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
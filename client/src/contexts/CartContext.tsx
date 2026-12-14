import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Product, ProductVariant } from "../types/product";
import { CartContext, type AddToCartResult, type CartItem } from "./cart-context";
import { getProductPrice } from "../services/productService";

interface CartProviderProps {
  children: ReactNode;
}

const CART_STORAGE_KEY = "eva_cart";

function getStockLimit(value: number) {
  const stock = Number(value);
  return Number.isSafeInteger(stock) && stock > 0 ? stock : 0;
}

function readStoredCart(): CartItem[] {
  try {
    const savedCart = localStorage.getItem(CART_STORAGE_KEY);
    const savedItems: unknown = savedCart ? JSON.parse(savedCart) : [];
    if (!Array.isArray(savedItems)) return [];

    const itemsByVariant = new Map<number, CartItem>();
    for (const item of savedItems as (Partial<CartItem> | null)[]) {
      const product = item?.product;
      const variant = item?.variant;
      const quantity = Number(item?.quantity);
      if (!product || !variant || !Number.isSafeInteger(product.ma_sp) ||
          !Number.isSafeInteger(variant.ma_bien_the) ||
          !Number.isSafeInteger(quantity) || quantity < 1) continue;

      const stock = getStockLimit(variant.so_luong_ton);
      if (stock === 0) continue;

      const previousQuantity = itemsByVariant.get(variant.ma_bien_the)?.quantity ?? 0;
      itemsByVariant.set(variant.ma_bien_the, {
        product,
        variant: { ...variant, so_luong_ton: stock },
        quantity: Math.min(stock, previousQuantity + quantity),
      });
    }

    return [...itemsByVariant.values()];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: CartProviderProps) {
  const [items, setItems] = useState(readStoredCart);
  const [voucherCode, setVoucherCode] = useState("");
  const itemsRef = useRef(items);

  useEffect(() => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  const commitItems = (nextItems: CartItem[]) => {
    localStorage.setItem("eva_cart_revision", `${Date.now()}-${Math.random()}`);
    itemsRef.current = nextItems;
    setItems(nextItems);
    if (!nextItems.length) setVoucherCode("");
  };

  const addToCart = (product: Product, variant: ProductVariant, quantity = 1): AddToCartResult => {
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      return { success: false, message: "Số lượng sản phẩm không hợp lệ." };
    }

    const currentItems = itemsRef.current;
    const existingItem = currentItems.find((item) => item.variant.ma_bien_the === variant.ma_bien_the);
    const currentQuantity = existingItem?.quantity ?? 0;
    const stock = getStockLimit(variant.so_luong_ton);
    const remaining = Math.max(0, stock - currentQuantity);

    if (quantity > remaining) {
      if (existingItem && stock !== existingItem.variant.so_luong_ton) {
        commitItems(stock === 0
          ? currentItems.filter((item) => item !== existingItem)
          : currentItems.map((item) => item === existingItem ? {
            ...item,
            variant: { ...item.variant, so_luong_ton: stock },
            quantity: Math.min(item.quantity, stock),
          } : item));
      }

      if (stock === 0) {
        return { success: false, message: existingItem
          ? "Biến thể này đã hết hàng và đã được xóa khỏi giỏ hàng."
          : "Biến thể này đã hết hàng." };
      }
      if (currentQuantity > stock) {
        return { success: false, message: `Tồn kho đã thay đổi. Giỏ hàng đã được cập nhật còn ${stock} sản phẩm của biến thể này.` };
      }
      if (remaining === 0) {
        return { success: false, message: `Giỏ hàng đã có đủ ${stock} sản phẩm còn trong kho của biến thể này.` };
      }
      return { success: false, message: `Bạn chỉ có thể thêm ${remaining} sản phẩm của biến thể này. Vui lòng giảm số lượng.` };
    }

    const nextItem = {
      product,
      variant: { ...variant, so_luong_ton: stock },
      quantity: currentQuantity + quantity,
    };
    commitItems(existingItem
      ? currentItems.map((item) => item === existingItem ? nextItem : item)
      : [...currentItems, nextItem]);
    return { success: true, quantity };
  };

  const updateQuantity = (variantId: number, quantity: number) => {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return;

    const currentItems = itemsRef.current;
    const existingItem = currentItems.find((item) => item.variant.ma_bien_the === variantId);
    if (!existingItem || quantity > getStockLimit(existingItem.variant.so_luong_ton) ||
        quantity === existingItem.quantity) return;

    commitItems(
      currentItems.map((item) =>
        item === existingItem ? { ...item, quantity } : item
      )
    );
  };

  const removeFromCart = (variantId: number) => {
    commitItems(
      itemsRef.current.filter(
        (item) => item.variant.ma_bien_the !== variantId
      )
    );
  };

  const clearCart = () => {
    commitItems([]);
  };

  const totalItems = items.reduce(
    (total, item) => total + item.quantity,
    0
  );

  const totalPrice = items.reduce((total, item) =>
    total + getProductPrice(item.product, item.variant) * item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        totalItems,
        totalPrice,
        voucherCode,
        setVoucherCode,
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

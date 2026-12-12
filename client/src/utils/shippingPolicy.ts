export interface FreeShippingPolicy {
  threshold: number;
}

export interface FreeShippingProgress extends FreeShippingPolicy {
  remaining: number;
}

export interface ShippingFees {
  fee: number;
  customer_fee: number;
  merchant_subsidy: number;
}

export function hasShippingFees(quote: unknown): quote is ShippingFees {
  if (!quote || typeof quote !== "object") return false;
  const { fee, customer_fee, merchant_subsidy } = quote as Partial<ShippingFees>;
  return typeof fee === "number" && Number.isSafeInteger(fee) && fee >= 0
    && typeof customer_fee === "number" && Number.isSafeInteger(customer_fee) && customer_fee >= 0
    && customer_fee <= fee && merchant_subsidy === fee - customer_fee;
}

const money = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

export const formatShippingMoney = (value: number) => `${money.format(value)} ₫`;

import { ShippingAddressError } from "./shipping-address-error.js";

export const MAX_ORDER_CENTS = 999_999_999_999_999n;

// DECIMAL values and the BANKING API use strings. Keep cents exact until serialization.
export function readCents(value) {
  if (typeof value !== "string" || !/^\d{1,13}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function formatCents(cents) {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}

export function bankingAmount(value) {
  const cents = readCents(value);
  if (cents === null || cents <= 0n || cents > MAX_ORDER_CENTS || cents % 100n !== 0n) {
    throw new ShippingAddressError(422, "BANKING_AMOUNT_NOT_SUPPORTED", "Thanh toán chuyển khoản yêu cầu tổng tiền nguyên đồng hợp lệ.");
  }
  return (cents / 100n).toString();
}

export function roundDiscountCents(cents, rate) {
  // An exact discount is rounded to a whole VND at the existing promotion step.
  return rate === undefined
    ? ((cents + 50n) / 100n) * 100n
    : ((cents * rate + 500_000n) / 1_000_000n) * 100n;
}

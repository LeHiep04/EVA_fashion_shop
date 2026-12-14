import { createHash } from "node:crypto";
import { compareUnsignedIds } from "../utils/order-id.js";
import { ShippingAddressError } from "../utils/shipping-address-error.js";

export function readCheckoutKey(value) {
  if (value === undefined) throw new ShippingAddressError(400, "IDEMPOTENCY_KEY_REQUIRED", "Thiếu mã yêu cầu đặt hàng.");
  if (typeof value !== "string" || value.length !== 36 || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)) {
    throw new ShippingAddressError(400, "IDEMPOTENCY_KEY_INVALID", "Mã yêu cầu đặt hàng không hợp lệ.");
  }
  return Buffer.from(value.replaceAll("-", ""), "hex");
}

export function checkoutFingerprint({ method, addressId, voucherId, normalizedItems, quoteId, note }) {
  const items = [...normalizedItems].map(([id, quantity]) => [String(id), quantity]);
  items.sort(([a], [b]) => compareUnsignedIds(a, b));
  return createHash("sha256").update(JSON.stringify([
    method, String(addressId), voucherId == null ? null : String(voucherId), items, quoteId, note,
  ])).digest();
}

export const scopedPaymentKey = (account, key) => createHash("sha256")
  .update("eva-checkout-payment:v1\0" + account + "\0").update(key).digest().subarray(0, 16);

export function idempotencyConflict() {
  return new ShippingAddressError(409, "CHECKOUT_IDEMPOTENCY_CONFLICT", "Mã yêu cầu này đã gắn với nội dung đặt hàng khác.");
}

const closed = () => new ShippingAddressError(409, "CHECKOUT_INTENT_CLOSED", "Lượt đặt này đã kết thúc. Vui lòng xác nhận một lượt đặt mới.");

export async function findCheckoutIntent(connection, customer, key) {
  const [[row]] = await connection.execute(`SELECT fingerprint, receipt, dh.trang_thai AS order_status
    FROM checkout_intent ci LEFT JOIN don_hang dh ON dh.ma_dh = ci.ma_dh AND dh.ma_kh = ci.ma_kh
    WHERE ci.ma_kh = CAST(? AS UNSIGNED) AND ci.intent_key = ?`, [customer, key]);
  return row ?? null;
}

export function replayCheckoutIntent(row, fingerprint) {
  if (!row) return null;
  if (!row.fingerprint) throw closed();
  if (fingerprint && !row.fingerprint.equals(fingerprint)) throw idempotencyConflict();
  if (!row.order_status) throw new Error("Checkout receipt owner mismatch");
  const order = row.receipt;
  return { ...order, trang_thai: row.order_status, replayed: true,
    ...(order.payment && { payment: { ...order.payment, replayed: true } }) };
}

export async function saveCheckoutIntent(connection, customer, key, fingerprint, order) {
  await connection.execute(`INSERT INTO checkout_intent (ma_kh, intent_key, fingerprint, ma_dh, receipt)
    VALUES (CAST(? AS UNSIGNED), ?, ?, CAST(? AS UNSIGNED), ?)`,
  [customer, key, fingerprint, String(order.ma_dh), JSON.stringify(order)]);
}

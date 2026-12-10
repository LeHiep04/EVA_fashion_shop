import { createHash } from "node:crypto";
import { normalizeCartItems, readCartInteger } from "../services/cart-pricing.service.js";
import { formatCents, readCents, bankingAmount } from "./banking-money.js";
import { compareUnsignedIds, readOrderId } from "./order-id.js";
import { ShippingAddressError } from "./shipping-address-error.js";

export function checkoutMethod(value) {
  if (value === undefined || value === "COD") return "COD";
  if (value === "BANKING") return value;
  throw new ShippingAddressError(400, "CHECKOUT_METHOD_INVALID", "Phương thức thanh toán không hợp lệ.");
}

export function bankingAddressAndVoucher(data) {
  const addressId = readOrderId(data?.ma_dia_chi);
  const voucherId = data?.ma_voucher == null ? null : readOrderId(data.ma_voucher);
  if (!addressId) throw new ShippingAddressError(400, "INVALID_ADDRESS", "Địa chỉ nhận hàng không hợp lệ.");
  if (data.ma_voucher != null && !voucherId) {
    throw new ShippingAddressError(400, "INVALID_VOUCHER", "Mã voucher không hợp lệ.");
  }
  return { addressId, voucherId };
}

export function readBankingInput(accountId, data, idempotencyKey) {
  if (idempotencyKey === undefined) {
    throw new ShippingAddressError(400, "IDEMPOTENCY_KEY_REQUIRED", "Thiếu mã yêu cầu đặt hàng.");
  }
  if (typeof idempotencyKey !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(idempotencyKey)) {
    throw new ShippingAddressError(400, "IDEMPOTENCY_KEY_INVALID", "Mã yêu cầu đặt hàng không hợp lệ.");
  }
  const { addressId, voucherId } = bankingAddressAndVoucher(data);
  const normalizedItems = normalizeCartItems(data.items, true);
  if (data.ghi_chu != null && (typeof data.ghi_chu !== "string" || data.ghi_chu.length > 500)) {
    throw new ShippingAddressError(400, "INVALID_ORDER_NOTE", "Ghi chú không hợp lệ.");
  }
  const quoteId = data.quote_id;
  if (quoteId == null || quoteId === "") {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_REQUIRED", "Vui lòng lấy báo giá vận chuyển trước khi đặt hàng.");
  }
  if (typeof quoteId !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(quoteId)) {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_INVALID", "Báo giá vận chuyển không hợp lệ.");
  }
  const note = data.ghi_chu?.trim() || null;
  const pricing = normalizeExpectedPricing(data.expected_pricing, normalizedItems.size);
  const key = Buffer.from(idempotencyKey.replaceAll("-", ""), "hex");
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([accountId, "BANKING", addressId, voucherId, [...normalizedItems], quoteId, note, pricing])).digest();
  return { addressId, voucherId, normalizedItems, key, fingerprint, pricing, note };
}

function normalizeExpectedPricing(pricing, lineCount) {
  const invalid = () => new ShippingAddressError(400, "BANKING_PRICING_INVALID", "Báo giá chuyển khoản không hợp lệ.");
  const decimal = value => {
    const cents = readCents(value);
    if (cents === null) throw invalid();
    return formatCents(cents);
  };
  const total = bankingAmount(pricing?.tong_tien);
  if (!Array.isArray(pricing.chi_tiet) || pricing.chi_tiet.length !== lineCount) throw invalid();
  const seen = new Set();
  const details = pricing.chi_tiet.map(item => {
    const id = readOrderId(item?.ma_bien_the);
    const quantity = readCartInteger(item?.so_luong);
    const campaign = item?.ma_flash_sale == null ? null : readOrderId(item.ma_flash_sale);
    if (!id || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999 || (item.ma_flash_sale != null && !campaign) || seen.has(id)) {
      throw invalid();
    }
    seen.add(id);
    return { ma_bien_the: id, so_luong: quantity, don_gia: decimal(item.don_gia), ma_flash_sale: campaign };
  });
  details.sort((left, right) => compareUnsignedIds(left.ma_bien_the, right.ma_bien_the));
  return {
    tam_tinh: decimal(pricing.tam_tinh), tien_giam: decimal(pricing.tien_giam), phi_van_chuyen: decimal(pricing.phi_van_chuyen),
    tong_tien: `${total}.00`, chi_tiet: details,
  };
}

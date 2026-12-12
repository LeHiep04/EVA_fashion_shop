import { createHash, randomBytes } from "node:crypto";
import db from "../config/database.js";
import { matchesGhnPickup } from "./ghn-pickup.service.js";
import { getCustomerId, hasShippingAddressSchema, isStandardizedAddress } from "./address.service.js";
import { calculateOrderPricing, normalizeCartItems, readCartInteger } from "./cart-pricing.service.js";
import { getGhnShippingQuote, readGhnShippingConfig } from "./ghn-shipping.service.js";
import { calculateShippingParcel, readShippingParcelConfig } from "./shipping-parcel.service.js";
import { ShippingAddressError } from "../utils/shipping-address-error.js";
import { bankingAddressAndVoucher, checkoutMethod } from "../utils/banking-checkout.js";
import { bankingAmount, formatCents, MAX_ORDER_CENTS, readCents } from "../utils/banking-money.js";
import { compareUnsignedIds } from "../utils/order-id.js";
import { requireSepayCheckout } from "../config/sepay.js";
import { requirePaymentRequestSchema } from "./payment-request.service.js";

const MAX_QUOTES = 1000;
const quotes = new Map();
const addressFields = [
  "ma_dia_chi", "nguoi_nhan", "so_dien_thoai", "dia_chi_chi_tiet",
  "tinh_thanh", "quan_huyen", "phuong_xa", "ghn_province_id", "ghn_district_id",
  "ghn_ward_code", "ghn_ward_id_v2", "ghn_address_version", "latitude", "longitude",
];

export async function hasShippingOrderSchema() {
  const [[row]] = await db.query(
    `SELECT COUNT(*) AS matched FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'don_hang' AND IS_NULLABLE = 'YES'
       AND ((COLUMN_NAME IN ('shipping_address_snapshot', 'shipping_quote_snapshot') AND DATA_TYPE = 'json')
         OR (COLUMN_NAME = 'estimated_delivery_at' AND DATA_TYPE = 'datetime'))`,
  );
  return Number(row.matched) === 3;
}

export async function getQuoteAddress(customerId, addressId, connection = db, { lockRows = false, exact = false } = {}) {
  const fields = exact ? ["CAST(ma_dia_chi AS CHAR) AS ma_dia_chi", ...addressFields.slice(1)] : addressFields;
  const [rows] = await connection.query(
    "SELECT " + fields.join(", ") + " FROM dia_chi WHERE ma_dia_chi = CAST(? AS UNSIGNED) AND ma_kh = CAST(? AS UNSIGNED) LIMIT 1"
      + (lockRows ? " FOR UPDATE" : ""),
    [addressId, customerId],
  );
  const address = rows[0];
  if (!address) {
    throw new ShippingAddressError(404, "ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ nhận hàng.");
  }
  if (!isStandardizedAddress(address)) {
    throw new ShippingAddressError(422, "ADDRESS_UPDATE_REQUIRED", "Vui lòng cập nhật địa chỉ nhận hàng để tính phí vận chuyển.");
  }
  return address;
}

function fingerprint({ address, normalizedItems, pricing, parcel, method = "COD" }) {
  const items = [...normalizedItems].sort(([left], [right]) => method === "BANKING" ? compareUnsignedIds(left, right) : left - right);
  const details = pricing.chi_tiet.map(item => [
    item.ma_bien_the, item.so_luong, item.don_gia, item.thanh_tien, item.ma_flash_sale,
  ]);
  return createHash("sha256").update(JSON.stringify([
    method, addressFields.map(field => address[field]),
    items,
    pricing.ma_voucher, pricing.voucher, pricing.tam_tinh, pricing.tien_giam, details, pricing.flash_sale_shortages,
    pricing.free_shipping,
    parcel.quantity, parcel.weight, parcel.length, parcel.width, parcel.height, parcel.insurance_value,
  ])).digest("hex");
}

function storeQuote(customerId, context, { pickup, baseUrl, environment, ...result }, ttlSeconds) {
  const now = Date.now();
  for (const [id, quote] of quotes) {
    if (quote.state !== "reserved" && quote.expiresAt <= now) quotes.delete(id);
  }
  if (quotes.size >= MAX_QUOTES) {
    const evictable = [...quotes].find(([, record]) => record.state !== "reserved");
    if (!evictable) {
      throw new ShippingAddressError(503, "SHIPPING_QUOTE_CAPACITY", "Hệ thống báo giá đang bận. Vui lòng thử lại.");
    }
    quotes.delete(evictable[0]);
  }

  const expiresAt = now + ttlSeconds * 1000;
  const quote = Object.freeze({
    quote_id: randomBytes(32).toString("base64url"),
    provider: "GHN",
    ...result,
    parcel: Object.freeze({ ...context.parcel }),
    expires_at: new Date(expiresAt).toISOString(),
  });
  quotes.set(quote.quote_id, {
    state: "ready", customerId, fingerprint: fingerprint(context), expiresAt, quote,
    quotedAt: new Date(now).toISOString(), pickup: Object.freeze(pickup), baseUrl, environment,
  });
  return quote;
}

function expiredQuote() {
  return new ShippingAddressError(409, "SHIPPING_QUOTE_EXPIRED", "Báo giá vận chuyển đã hết hạn.");
}

function findAvailableQuote(quoteId, customerId, checkout) {
  const record = quotes.get(quoteId);
  if (!record || record.customerId !== customerId) {
    throw new ShippingAddressError(404, "SHIPPING_QUOTE_NOT_FOUND", "Không tìm thấy báo giá vận chuyển.");
  }
  if (record.state === "used") {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_ALREADY_USED", "Báo giá vận chuyển đã được dùng.");
  }
  // A BANKING retry reaches this point only after taking the customer lock and finding no committed intent.
  const recoverable = record.state === "unknown" && checkout && record.checkout?.key.equals(checkout.key);
  if (recoverable && !record.checkout.fingerprint.equals(checkout.fingerprint)) {
    throw new ShippingAddressError(409, "CHECKOUT_IDEMPOTENCY_CONFLICT", "Mã yêu cầu đặt hàng đã được sử dụng.");
  }
  if (record.state !== "ready" && !recoverable) {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_IN_USE", "Báo giá đang được xử lý. Vui lòng kiểm tra lịch sử đơn hàng.");
  }
  if (record.expiresAt <= Date.now()) {
    quotes.delete(quoteId);
    throw expiredQuote();
  }
  return record;
}

export function assertShippingQuoteAvailable(quoteId, customerId, checkout) {
  try {
    findAvailableQuote(quoteId, customerId, checkout);
  } catch (error) {
    if (error.code === "SHIPPING_QUOTE_NOT_FOUND") {
      throw new ShippingAddressError(409, "SHIPPING_QUOTE_INVALID", "Báo giá vận chuyển không hợp lệ.");
    }
    throw error;
  }
}

export function validateShippingQuote(quoteId, { customerId, ...context }, checkout) {
  const record = findAvailableQuote(quoteId, customerId, checkout);
  const { baseUrl, environment, pickup } = readGhnShippingConfig();
  if (record.fingerprint !== fingerprint(context) || record.baseUrl !== baseUrl
      || record.environment !== environment || !matchesGhnPickup(record.pickup, pickup.snapshot)) {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_CHANGED", "Thông tin đơn hàng đã thay đổi. Vui lòng lấy báo giá mới.");
  }
  return record.quote;
}

// Callers settle the reservation only when they know the transaction outcome.
export function reserveShippingQuote(quoteId, context, checkout) {
  assertShippingQuoteAvailable(quoteId, context.customerId, checkout);
  const quote = validateShippingQuote(quoteId, context, checkout);
  const record = quotes.get(quoteId);
  const { estimated_delivery_at: eta, service_id: service, service_type_id: type, fee } = quote;
  const canOmitEta = record.environment === "PRODUCTION"
    && (record.pickup.address_version === 2 || context.address.ghn_address_version === 2);
  const etaValid = (canOmitEta && eta === null)
    || (typeof eta === "string" && /^[1-9]\d{3}-/.test(eta) && Number.isFinite(Date.parse(eta)));
  if (quote.provider !== "GHN" || !Number.isSafeInteger(service) || service <= 0 || type !== 2
      || !Number.isSafeInteger(fee) || fee < 0 || !etaValid) {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_INVALID", "Báo giá vận chuyển không hợp lệ.");
  }
  record.state = "reserved";
  return {
    snapshot: {
      ...quote, quoted_at: record.quotedAt, pickup: record.pickup,
      environment: record.environment,
    },
    assertFresh() {
      if (record.expiresAt <= Date.now()) throw expiredQuote();
    },
    consume() { record.state = "used"; delete record.checkout; },
    reopen() { record.state = "ready"; delete record.checkout; },
    quarantine(input) {
      record.state = "unknown";
      if (input) record.checkout = { key: input.key, fingerprint: input.fingerprint };
    },
  };
}

export function pricingWithShipping(pricing, fee, exact = false) {
  const customerFee = pricing.free_shipping.remaining === 0 ? 0 : fee;
  const charges = { customer_fee: customerFee, merchant_subsidy: fee - customerFee };
  if (exact) {
    const subtotal = readCents(pricing.tam_tinh), discount = readCents(pricing.tien_giam);
    if (subtotal !== null && discount !== null && discount <= subtotal && Number.isSafeInteger(fee) && fee >= 0
        && BigInt(fee) * 100n <= MAX_ORDER_CENTS) {
      const shipping = BigInt(customerFee) * 100n;
      const total = subtotal - discount + shipping;
      if (total <= MAX_ORDER_CENTS) {
        const amount = formatCents(total);
        bankingAmount(amount);
        return { pricing: { ...pricing, phi_van_chuyen: formatCents(shipping), tong_tien: amount }, charges };
      }
    }
    throw new ShippingAddressError(422, "BANKING_AMOUNT_NOT_SUPPORTED", "Tổng tiền hoặc phí vận chuyển vượt phạm vi hỗ trợ.");
  }
  const subtotal = Math.round(pricing.tam_tinh * 100);
  const discount = Math.round(pricing.tien_giam * 100);
  const total = subtotal - discount + customerFee * 100;
  if (![subtotal, discount, fee * 100, total].every(cents => Number.isSafeInteger(cents)
      && cents >= 0 && cents <= MAX_ORDER_CENTS)
      || !Number.isSafeInteger(fee) || discount > subtotal
      || !Number.isFinite(pricing.tam_tinh) || pricing.tam_tinh < 0
      || !Number.isFinite(pricing.tien_giam) || pricing.tien_giam < 0) {
    throw new ShippingAddressError(422, "SHIPPING_TOTAL_OUT_OF_RANGE", "Tổng tiền hoặc phí vận chuyển vượt phạm vi hỗ trợ.");
  }
  return {
    pricing: { ...pricing, tam_tinh: subtotal / 100, tien_giam: discount / 100, phi_van_chuyen: customerFee, tong_tien: total / 100 },
    charges,
  };
}

export async function createShippingQuote(accountId, data) {
  const method = checkoutMethod(data?.phuong_thuc);
  const exact = method === "BANKING";
  if (exact) {
    requireSepayCheckout();
    await requirePaymentRequestSchema();
    if (!await hasShippingOrderSchema()) {
      throw new ShippingAddressError(503, "SHIPPING_CHECKOUT_SCHEMA_NOT_READY", "Hệ thống chưa hỗ trợ lưu thông tin vận chuyển.");
    }
  }
  const { addressId, voucherId } = exact ? bankingAddressAndVoucher(data) : {
    addressId: readCartInteger(data?.ma_dia_chi), voucherId: data?.ma_voucher == null ? null : readCartInteger(data.ma_voucher),
  };
  if (!exact && (!Number.isSafeInteger(addressId) || addressId <= 0)) {
    throw new ShippingAddressError(400, "INVALID_ADDRESS", "Vui lòng chọn địa chỉ nhận hàng.");
  }
  if (!exact && voucherId !== null && (!Number.isSafeInteger(voucherId) || voucherId <= 0)) {
    throw new ShippingAddressError(400, "INVALID_VOUCHER", "Mã voucher không hợp lệ.");
  }

  const normalizedItems = normalizeCartItems(data?.items, exact);
  const customerId = await getCustomerId(accountId, exact);
  if (!await hasShippingAddressSchema()) {
    throw new ShippingAddressError(409, "ADDRESS_SCHEMA_NOT_READY", "Hệ thống chưa hỗ trợ địa chỉ chuẩn hóa.");
  }
  const address = await getQuoteAddress(customerId, addressId, db, { exact });
  const config = readShippingParcelConfig();
  const pricing = await calculateOrderPricing(normalizedItems, { voucherId, exact });
  const parcel = calculateShippingParcel(normalizedItems, pricing.tam_tinh, config);

  const result = await getGhnShippingQuote(address, parcel);
  const { pricing: shippingPricing, charges } = pricingWithShipping(pricing, result.fee, exact);
  const shipping_quote = storeQuote(customerId, { address, normalizedItems, pricing, parcel, method },
    { ...result, ...charges }, config.ttlSeconds);
  if (exact) return { pricing: shippingPricing, pricing_exact: shippingPricing, shipping_quote };
  return {
    pricing: shippingPricing,
    shipping_quote,
  };
}

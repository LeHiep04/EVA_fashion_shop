import { createHash, randomBytes } from "node:crypto";
import db from "../config/database.js";
import { GHN_STAGING_BASE_URL } from "./ghn.service.js";
import { getCustomerId, hasShippingAddressSchema, isStandardizedAddress } from "./address.service.js";
import { calculateOrderPricing, normalizeCartItems, readCartInteger } from "./cart-pricing.service.js";
import { getGhnShippingQuote, readGhnShippingConfig } from "./ghn-shipping.service.js";
import { calculateShippingParcel, readShippingParcelConfig } from "./shipping-parcel.service.js";
import { ShippingAddressError } from "../utils/shipping-address-error.js";

const MAX_QUOTES = 1000;
const quotes = new Map();
const addressFields = [
  "ma_dia_chi", "nguoi_nhan", "so_dien_thoai", "dia_chi_chi_tiet",
  "tinh_thanh", "quan_huyen", "phuong_xa", "ghn_province_id", "ghn_district_id",
  "ghn_ward_code", "ghn_ward_id_v2", "ghn_address_version", "latitude", "longitude",
];

export async function getQuoteAddress(customerId, addressId, connection = db, { lockRows = false } = {}) {
  const [rows] = await connection.query(
    "SELECT " + addressFields.join(", ") + " FROM dia_chi WHERE ma_dia_chi = ? AND ma_kh = ? LIMIT 1" + (lockRows ? " FOR UPDATE" : ""),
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

function fingerprint({ address, normalizedItems, pricing, parcel }) {
  const items = [...normalizedItems].sort(([left], [right]) => left - right);
  const details = pricing.chi_tiet.map(item => [
    item.ma_bien_the, item.so_luong, item.don_gia, item.thanh_tien, item.ma_flash_sale,
  ]);
  return createHash("sha256").update(JSON.stringify([
    addressFields.map(field => address[field]),
    items,
    pricing.ma_voucher, pricing.voucher, pricing.tam_tinh, pricing.tien_giam, details, pricing.flash_sale_shortages,
    parcel.quantity, parcel.weight, parcel.length, parcel.width, parcel.height, parcel.insurance_value,
  ])).digest("hex");
}

function storeQuote(customerId, context, { pickup, baseUrl, ...result }, ttlSeconds) {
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
    quotedAt: new Date(now).toISOString(), pickup: Object.freeze(pickup), baseUrl,
  });
  return quote;
}

function expiredQuote() {
  return new ShippingAddressError(409, "SHIPPING_QUOTE_EXPIRED", "Báo giá vận chuyển đã hết hạn.");
}

function findAvailableQuote(quoteId, customerId) {
  const record = quotes.get(quoteId);
  if (!record || record.customerId !== customerId) {
    throw new ShippingAddressError(404, "SHIPPING_QUOTE_NOT_FOUND", "Không tìm thấy báo giá vận chuyển.");
  }
  if (record.state === "used") {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_ALREADY_USED", "Báo giá vận chuyển đã được dùng.");
  }
  if (record.state !== "ready") {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_IN_USE", "Báo giá đang được xử lý. Vui lòng kiểm tra lịch sử đơn hàng.");
  }
  if (record.expiresAt <= Date.now()) {
    quotes.delete(quoteId);
    throw expiredQuote();
  }
  return record;
}

export function assertShippingQuoteAvailable(quoteId, customerId) {
  try {
    findAvailableQuote(quoteId, customerId);
  } catch (error) {
    if (error.code === "SHIPPING_QUOTE_NOT_FOUND") {
      throw new ShippingAddressError(409, "SHIPPING_QUOTE_INVALID", "Báo giá vận chuyển không hợp lệ.");
    }
    throw error;
  }
}

export function validateShippingQuote(quoteId, { customerId, ...context }) {
  const record = findAvailableQuote(quoteId, customerId);
  const { baseUrl, shopId, district, ward } = readGhnShippingConfig();
  if (record.fingerprint !== fingerprint(context) || record.baseUrl !== baseUrl
      || record.pickup.shop_id !== shopId || record.pickup.district_id !== district || record.pickup.ward_code !== ward) {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_CHANGED", "Thông tin đơn hàng đã thay đổi. Vui lòng lấy báo giá mới.");
  }
  return record.quote;
}

// Callers settle the reservation only when they know the transaction outcome.
export function reserveShippingQuote(quoteId, context) {
  assertShippingQuoteAvailable(quoteId, context.customerId);
  const quote = validateShippingQuote(quoteId, context);
  const record = quotes.get(quoteId);
  const { estimated_delivery_at: eta, service_id: service, service_type_id: type, fee } = quote;
  if (quote.provider !== "GHN" || !Number.isSafeInteger(service) || service <= 0 || type !== 2
      || !Number.isSafeInteger(fee) || fee < 0 || !/^[1-9]\d{3}-/.test(eta) || !Number.isFinite(Date.parse(eta))) {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_INVALID", "Báo giá vận chuyển không hợp lệ.");
  }
  record.state = "reserved";
  return {
    snapshot: {
      ...quote, quoted_at: record.quotedAt, pickup: record.pickup,
      environment: record.baseUrl === GHN_STAGING_BASE_URL ? "STAGING" : "PRODUCTION",
    },
    assertFresh() {
      if (record.expiresAt <= Date.now()) throw expiredQuote();
    },
    consume() { record.state = "used"; },
    reopen() { record.state = "ready"; },
    quarantine() { record.state = "unknown"; },
  };
}

const MAX_ORDER_CENTS = 999_999_999_999_999;

export function pricingWithShipping(pricing, fee) {
  const subtotal = Math.round(pricing.tam_tinh * 100);
  const discount = Math.round(pricing.tien_giam * 100);
  const shipping = fee * 100;
  const total = subtotal - discount + shipping;
  if (![subtotal, discount, shipping, total].every(cents => Number.isSafeInteger(cents)
      && cents >= 0 && cents <= MAX_ORDER_CENTS)
      || !Number.isSafeInteger(fee) || discount > subtotal
      || !Number.isFinite(pricing.tam_tinh) || pricing.tam_tinh < 0
      || !Number.isFinite(pricing.tien_giam) || pricing.tien_giam < 0) {
    throw new ShippingAddressError(422, "SHIPPING_TOTAL_OUT_OF_RANGE", "Tổng tiền hoặc phí vận chuyển vượt phạm vi hỗ trợ.");
  }
  return { ...pricing, tam_tinh: subtotal / 100, tien_giam: discount / 100, phi_van_chuyen: fee, tong_tien: total / 100 };
}

export async function createShippingQuote(accountId, data) {
  const addressId = readCartInteger(data?.ma_dia_chi);
  const voucherId = data?.ma_voucher == null ? null : readCartInteger(data.ma_voucher);
  if (!Number.isSafeInteger(addressId) || addressId <= 0) {
    throw new ShippingAddressError(400, "INVALID_ADDRESS", "Vui lòng chọn địa chỉ nhận hàng.");
  }
  if (voucherId !== null && (!Number.isSafeInteger(voucherId) || voucherId <= 0)) {
    throw new ShippingAddressError(400, "INVALID_VOUCHER", "Mã voucher không hợp lệ.");
  }

  const normalizedItems = normalizeCartItems(data?.items);
  const customerId = await getCustomerId(accountId);
  if (!await hasShippingAddressSchema()) {
    throw new ShippingAddressError(409, "ADDRESS_SCHEMA_NOT_READY", "Hệ thống chưa hỗ trợ địa chỉ chuẩn hóa.");
  }
  const address = await getQuoteAddress(customerId, addressId);
  const config = readShippingParcelConfig();
  const pricing = await calculateOrderPricing(normalizedItems, { voucherId });
  const parcel = calculateShippingParcel(normalizedItems, pricing.tam_tinh, config);

  const result = await getGhnShippingQuote(address, parcel);
  const shippingPricing = pricingWithShipping(pricing, result.fee);
  const shipping_quote = storeQuote(customerId, { address, normalizedItems, pricing, parcel }, result, config.ttlSeconds);
  return {
    pricing: shippingPricing,
    shipping_quote,
  };
}

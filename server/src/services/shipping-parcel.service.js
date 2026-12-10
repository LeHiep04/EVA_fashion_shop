import { ShippingAddressError } from "../utils/shipping-address-error.js";
import { readCents } from "../utils/banking-money.js";

const MAX_LIGHT_WEIGHT_GRAMS = 19_999;
const MAX_DIMENSION_CM = 200;
const MAX_INSURANCE_VALUE = 5_000_000;

function positiveSetting(name, maximum, env) {
  const value = env[name]?.trim();
  const parsed = Number(value);
  if (!/^\d+$/.test(value ?? "") || !Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new ShippingAddressError(503, "SHIPPING_QUOTE_NOT_CONFIGURED", "Cấu hình kiện hàng chưa hợp lệ.");
  }
  return parsed;
}

export function readShippingParcelConfig(env = process.env) {
  return {
    itemWeight: positiveSetting("GHN_ITEM_WEIGHT_GRAMS", MAX_LIGHT_WEIGHT_GRAMS, env),
    packagingWeight: positiveSetting("GHN_PACKAGING_WEIGHT_GRAMS", MAX_LIGHT_WEIGHT_GRAMS, env),
    length: positiveSetting("GHN_PACKAGE_LENGTH_CM", MAX_DIMENSION_CM, env),
    width: positiveSetting("GHN_PACKAGE_WIDTH_CM", MAX_DIMENSION_CM, env),
    packagingHeight: positiveSetting("GHN_PACKAGING_HEIGHT_CM", MAX_DIMENSION_CM, env),
    itemHeight: positiveSetting("GHN_ITEM_HEIGHT_CM", MAX_DIMENSION_CM, env),
    ttlSeconds: positiveSetting("GHN_QUOTE_TTL_SECONDS", 300, env),
  };
}

export function calculateShippingParcel(normalizedItems, subtotal, config = readShippingParcelConfig()) {
  let quantity = 0;
  for (const count of normalizedItems.values()) {
    if (!Number.isSafeInteger(count) || count <= 0) {
      throw new ShippingAddressError(400, "INVALID_SHIPPING_QUANTITY", "Số lượng trong kiện hàng không hợp lệ.");
    }
    quantity += count;
  }
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new ShippingAddressError(400, "INVALID_SHIPPING_QUANTITY", "Số lượng trong kiện hàng không hợp lệ.");
  }

  const weight = quantity * config.itemWeight + config.packagingWeight;
  const height = config.packagingHeight + quantity * config.itemHeight;
  if (weight > MAX_LIGHT_WEIGHT_GRAMS || height > MAX_DIMENSION_CM) {
    throw new ShippingAddressError(422, "SHIPPING_PARCEL_LIMIT_EXCEEDED", "Kiện hàng vượt giới hạn dịch vụ hàng nhẹ của GHN.");
  }

  const exact = typeof subtotal === "string";
  const cents = exact ? readCents(subtotal) : null;
  const insuranceValue = exact ? (cents === null ? 0n : (cents + 99n) / 100n) : Math.ceil(subtotal);
  if ((exact ? cents === null : !Number.isFinite(subtotal) || subtotal < 0) || insuranceValue > MAX_INSURANCE_VALUE) {
    throw new ShippingAddressError(422, "SHIPPING_INSURANCE_LIMIT_EXCEEDED", "Giá trị khai báo vượt phạm vi GHN hỗ trợ.");
  }
  return {
    quantity,
    weight,
    length: config.length,
    width: config.width,
    height,
    insurance_value: Number(insuranceValue),
  };
}

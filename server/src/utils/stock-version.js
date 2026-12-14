import { readOrderId } from "./order-id.js";
import { ShippingAddressError } from "./shipping-address-error.js";

export function readStockQuantity(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) return null;
  const quantity = Number(value);
  return Number.isInteger(quantity) && quantity >= 0 && quantity <= 2147483647 ? quantity : null;
}

export function readStockVersion(value) {
  if (value === "0" || value === 0) return "0";
  return readOrderId(value);
}

export const stockConflict = () => new ShippingAddressError(409, "STOCK_VERSION_CONFLICT",
  "Tồn kho vừa thay đổi. Vui lòng tải tồn kho mới trước khi lưu lại.");

export const stockPreconditionRequired = () => new ShippingAddressError(428, "STOCK_VERSION_REQUIRED",
  "Vui lòng tải tồn kho hiện tại trước khi điều chỉnh.");

import { setTimeout as delay } from "node:timers/promises";
import { readGhnConfig, readGhnId, readWardCode } from "./ghn.service.js";
import { readGhnPickup, verifyGhnLocation, verifyGhnPickup } from "./ghn-pickup.service.js";
import { ShippingAddressError } from "../utils/shipping-address-error.js";

const LIGHT_SERVICE = 2;
const SHIPPING_PATH = "/v2/shipping-order";
const TIMEOUT_MS = 3000;
const ATTEMPTS = 2;

const invalidResponse = () => new ShippingAddressError(
  502, "GHN_SHIPPING_INVALID_RESPONSE", "GHN trả về dữ liệu báo giá không hợp lệ.",
);
const unavailable = () => new ShippingAddressError(
  502, "GHN_SHIPPING_UNAVAILABLE", "GHN chưa thể báo giá cho tuyến giao hàng này. Vui lòng thử lại.",
);
const temporary = (status) => status === 408 || status === 429 || (status >= 500 && status <= 599);

export function readGhnShippingConfig() {
  const config = readGhnConfig();
  const pickup = config && readGhnPickup(config);
  if (!pickup) {
    throw new ShippingAddressError(503, "GHN_SHIPPING_NOT_CONFIGURED", "Chưa cấu hình dịch vụ hoặc kho gửi GHN.");
  }
  return { ...config, pickup };
}

function destination(address) {
  if (address.ghn_address_version === 1) {
    const district = readGhnId(address.ghn_district_id);
    const ward = readWardCode(address.ghn_ward_code);
    if (district && ward) {
      return {
        available: { to_district: district },
        quote: { to_district_id: district, to_ward_code: ward },
      };
    }
  } else if (address.ghn_address_version === 2) {
    const ward = readGhnId(address.ghn_ward_id_v2);
    const parts = [address.dia_chi_chi_tiet, address.phuong_xa, address.tinh_thanh];
    if (ward && parts.every(value => typeof value === "string" && value.trim())) {
      const fields = {
        is_new_to_address: true,
        to_ward_id_v2: ward,
        to_address_v2: parts.map(value => value.trim()).join(", "),
      };
      return { available: fields, quote: fields };
    }
  }
  throw new ShippingAddressError(422, "ADDRESS_UPDATE_REQUIRED", "Vui lòng cập nhật địa chỉ nhận hàng để tính phí vận chuyển.");
}

async function post(config, path, payload) {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const response = await fetch(config.baseUrl + SHIPPING_PATH + path, {
        method: "POST",
        headers: { Token: config.token, ShopId: String(config.shopId), "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        redirect: "error",
        signal,
      });
      const body = await response.json().catch(error => {
        if (signal.aborted) throw error;
        return null;
      });
      if (temporary(response.status) || (response.ok && temporary(body?.code))) {
        if (attempt === ATTEMPTS) throw unavailable();
      } else {
        if (!response.ok || (Number.isInteger(body?.code) && body.code !== 200)) throw unavailable();
        if (body?.code !== 200 || body.data === undefined) throw invalidResponse();
        return body.data;
      }
    } catch (error) {
      if (error instanceof ShippingAddressError) throw error;
      if (attempt === ATTEMPTS) {
        if (signal.aborted) {
          throw new ShippingAddressError(504, "GHN_SHIPPING_TIMEOUT", "GHN phản hồi quá chậm. Vui lòng thử lại.");
        }
        throw unavailable();
      }
    }
    await delay(200);
  }
}

function lightService(data) {
  if (!Array.isArray(data) || data.some(service => !service
    || !Number.isInteger(service.service_type_id) || !Number.isInteger(service.service_id)
    || !readGhnId(service.service_id))) {
    throw invalidResponse();
  }
  const selected = data.find(service => service.service_type_id === LIGHT_SERVICE);
  if (!selected) {
    throw new ShippingAddressError(422, "GHN_NO_LIGHT_SERVICE", "GHN không có dịch vụ hàng nhẹ cho địa chỉ này.");
  }
  return { service_id: selected.service_id, service_type_id: LIGHT_SERVICE };
}

function parseIso(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw invalidResponse();
  }
  const day = value.slice(0, 10);
  const calendarDate = new Date(day + "T00:00:00.000Z");
  const date = new Date(value);
  if (!Number.isFinite(+date) || !Number.isFinite(+calendarDate) || calendarDate.toISOString().slice(0, 10) !== day) {
    throw invalidResponse();
  }
  return date;
}

function leadtime(data) {
  const seconds = data?.leadtime;
  const at = new Date(seconds * 1000);
  if (!Number.isSafeInteger(seconds) || seconds <= 0 || !Number.isFinite(+at)) throw invalidResponse();
  const range = data.leadtime_order;
  if (range == null) {
    return { estimated_delivery_at: at.toISOString(), estimated_delivery_from: null, estimated_delivery_to: null };
  }
  const from = parseIso(range.from_estimate_date);
  const to = parseIso(range.to_estimate_date);
  if (from > to) throw invalidResponse();
  return {
    estimated_delivery_at: at.toISOString(),
    estimated_delivery_from: from.toISOString(),
    estimated_delivery_to: to.toISOString(),
  };
}

export async function getGhnShippingQuote(address, parcel) {
  const config = readGhnShippingConfig();
  const recipient = destination(address);
  const pickup = config.pickup;
  const production = config.environment === "PRODUCTION";
  const newPickup = pickup.version === 2;
  // GHN documents leadtime with legacy district/ward codes only.
  const canQuoteEta = !production || (!newPickup && address.ghn_address_version === 1);
  if (production) {
    const [validPickup, validRecipient] = await Promise.all([
      verifyGhnPickup(config, pickup),
      verifyGhnLocation(config, {
        version: address.ghn_address_version, provinceId: readGhnId(address.ghn_province_id),
        districtId: address.ghn_district_id == null ? undefined : readGhnId(address.ghn_district_id),
        wardId: address.ghn_address_version === 2 ? readGhnId(address.ghn_ward_id_v2) : readWardCode(address.ghn_ward_code),
        provinceName: address.tinh_thanh, districtName: address.quan_huyen, wardName: address.phuong_xa,
      }),
    ]);
    if (!validPickup) throw new ShippingAddressError(503, "GHN_SHIPPING_NOT_CONFIGURED", "Chưa xác minh được shop hoặc kho gửi GHN Production.");
    if (!validRecipient) throw new ShippingAddressError(422, "ADDRESS_UPDATE_REQUIRED", "Vui lòng xác minh lại địa chỉ theo danh mục GHN Production.");
  }
  const originFields = newPickup ? {
    is_new_from_address: true, from_ward_id_v2: pickup.wardId, from_address_v2: pickup.sender.from_address,
  } : (address.ghn_address_version === 2 ? { is_new_from_address: false } : {});
  const service = lightService(await post(config, "/available-services", {
    shop_id: config.shopId,
    ...(!newPickup && { from_district: pickup.districtId }),
    ...originFields,
    ...recipient.available,
  }));
  const { weight, length, width, height, insurance_value } = parcel;
  const payload = {
    ...(!newPickup && { from_district_id: pickup.districtId, from_ward_code: pickup.wardId }),
    ...originFields,
    ...recipient.quote,
    service_type_id: service.service_type_id,
    weight, length, width, height,
  };
  const [fee, estimate] = await Promise.all([
    post(config, "/fee", { ...payload, insurance_value }),
    canQuoteEta ? post(config, "/leadtime", payload) : null,
  ]);
  if (!Number.isSafeInteger(fee?.total) || fee.total < 0) throw invalidResponse();
  return {
    ...service, fee: fee.total,
    ...(canQuoteEta ? leadtime(estimate) : {
      estimated_delivery_at: null, estimated_delivery_from: null, estimated_delivery_to: null,
    }),
    baseUrl: config.baseUrl,
    environment: config.environment,
    pickup: pickup.snapshot,
  };
}

import {
  GHN_STAGING_BASE_URL, getDistrict, getProvince, getWards, readGhnConfig, readGhnId, readWardCode,
} from "./ghn.service.js";
import { ShipmentError } from "../utils/shipment-error.js";

const PATH = "/v2/shipping-order";
const TIMEOUT_MS = 5000;
const MAX_COD = 50_000_000;
const MAX_FEE = 9_999_999_999_999;
const NOTES = new Set(["KHONGCHOXEMHANG", "CHOXEMHANGKHONGTHU", "CHOTHUHANG"]);
const DOCUMENTED_REJECTIONS = new Set([
  "PHONE_INVALID", "CLIENT_NOT_OWNER_OF_SHOP", "ROUTE_NOT_FOUND_SERVICE", "SERVICE_NOT_FOUND_CONFIG_FEE",
]);
const GHN_STATUSES = new Set([
  "ready_to_pick", "picking", "money_collect_picking", "picked", "storing", "sorting", "transporting",
  "delivering", "money_collect_delivering", "delivered", "delivery_fail", "waiting_to_return", "return",
  "return_transporting", "return_sorting", "returning", "return_fail", "returned", "cancel", "exception",
  "lost", "damage", "scrap",
]);

const text = (value, limit) => typeof value === "string" && value.trim()
  && [...value].length <= limit && !/\p{Cc}/u.test(value);
const phone = (value) => typeof value === "string" && /^0[35789]\d{8}$/.test(value);
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

const notConfigured = () => new ShipmentError(
  503, "GHN_SHIPMENT_NOT_CONFIGURED", "Chưa cấu hình đầy đủ dịch vụ tạo vận đơn GHN staging.",
);
const invalidQuote = () => new ShipmentError(
  422, "SHIPMENT_QUOTE_INVALID", "Snapshot báo giá vận chuyển của đơn hàng không hợp lệ.",
);
const invalidAddress = () => new ShipmentError(
  422, "SHIPMENT_ADDRESS_INVALID", "Địa chỉ trong snapshot của đơn hàng không hợp lệ.",
);

export function requireGhnShipmentConfig({ forCreate = false } = {}) {
  if (process.env.GHN_SHIPMENT_ENABLED !== "true") {
    throw new ShipmentError(503, "SHIPMENT_DISABLED", "Tính năng vận đơn GHN đang tắt.");
  }
  const config = readGhnConfig();
  if (!config || config.baseUrl !== GHN_STAGING_BASE_URL) throw notConfigured();
  const environment = "STAGING";
  if (!forCreate) return { ...config, environment };

  const provinceId = readGhnId(process.env.GHN_SHIPMENT_FROM_PROVINCE_ID);
  const districtId = readGhnId(process.env.GHN_FROM_DISTRICT_ID);
  const wardCode = readWardCode(process.env.GHN_FROM_WARD_CODE);
  const name = process.env.GHN_SHIPMENT_FROM_NAME?.trim();
  const senderPhone = process.env.GHN_SHIPMENT_FROM_PHONE?.trim();
  const street = process.env.GHN_SHIPMENT_FROM_ADDRESS?.trim();
  const province = process.env.GHN_SHIPMENT_FROM_PROVINCE_NAME?.trim();
  const district = process.env.GHN_SHIPMENT_FROM_DISTRICT_NAME?.trim();
  const ward = process.env.GHN_SHIPMENT_FROM_WARD_NAME?.trim();
  const requiredNote = process.env.GHN_SHIPMENT_REQUIRED_NOTE?.trim();
  if (!provinceId || !districtId || !wardCode || !text(name, 120) || !phone(senderPhone)
      || ![street, province, district, ward].every(value => text(value, 255)) || !NOTES.has(requiredNote)) {
    throw notConfigured();
  }
  const address = [street, ward, district, province].join(", ");
  if (!text(address, 1024)) throw notConfigured();

  return {
    ...config, environment, provinceId, districtId, wardCode, requiredNote,
    sender: {
      from_name: name, from_phone: senderPhone, from_address: address,
      from_ward_name: ward, from_district_name: district, from_province_name: province,
      is_new_from_address: false,
    },
  };
}

function receiver(address) {
  const {
    nguoi_nhan: name, so_dien_thoai: number, dia_chi_chi_tiet: street,
    tinh_thanh: province, quan_huyen: district, phuong_xa: ward,
    ghn_address_version: version, ghn_province_id: provinceId, ghn_district_id: districtId,
    ghn_ward_code: wardCode, ghn_ward_id_v2: wardId,
  } = address;
  const isNew = version === 2;
  if (!readGhnId(provinceId) || !text(name, 120) || !/\p{L}/u.test(name) || !text(street, 255)
      || !text(province, 120) || !text(ward, 120)
      || (isNew ? !readGhnId(wardId) || districtId != null || wardCode != null || district != null
        : version !== 1 || wardId != null || !readGhnId(districtId) || !readWardCode(wardCode) || !text(district, 120))) {
    throw invalidAddress();
  }
  if (!phone(number)) {
    throw new ShipmentError(422, "SHIPMENT_PHONE_INVALID", "Số điện thoại người nhận trong snapshot không hợp lệ.");
  }
  return {
    to_name: name, to_phone: number,
    to_address: (isNew ? [street, ward, province] : [street, ward, district, province]).join(", "),
    to_ward_name: ward, to_province_name: province, is_new_to_address: isNew,
    ...(!isNew && { to_district_name: district }),
  };
}

function amountInXu(value) {
  const match = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(String(value));
  return match ? BigInt(match[1]) * 100n + BigInt((match[2] || "").padEnd(2, "0")) : null;
}

function codAmount(order, payments) {
  const total = amountInXu(order.tong_tien);
  const payment = payments[0];
  if (payments.length !== 1 || total === null || total !== amountInXu(payment.so_tien)) {
    throw new ShipmentError(422, "SHIPMENT_PAYMENT_INVALID", "Thông tin hoặc số tiền thanh toán cần được đối soát.");
  }
  if (payment.phuong_thuc === "COD" && payment.trang_thai === "PENDING"
      && payment.ma_giao_dich == null && total % 100n === 0n && total <= BigInt(MAX_COD) * 100n) {
    return Number(total / 100n);
  }
  if (["BANKING", "MOMO", "VNPAY"].includes(payment.phuong_thuc) && payment.trang_thai === "PAID"
      && typeof payment.ma_giao_dich === "string" && payment.ma_giao_dich.trim()) {
    return 0;
  }
  throw new ShipmentError(422, "SHIPMENT_PAYMENT_INVALID", "Trạng thái hoặc số tiền thanh toán chưa đủ điều kiện tạo vận đơn.");
}

export function buildGhnShipmentPayload(config, order, details, payments, clientCode) {
  const { shipping_address_snapshot: address, shipping_quote_snapshot: quote } = order;
  if (!object(address) || !object(quote)) {
    throw new ShipmentError(422, "SHIPMENT_SNAPSHOT_REQUIRED", "Đơn hàng thiếu snapshot địa chỉ hoặc báo giá vận chuyển.");
  }
  if (quote.environment !== config.environment || quote.pickup?.shop_id !== config.shopId
      || quote.pickup?.district_id !== config.districtId || quote.pickup?.ward_code !== config.wardCode) {
    throw new ShipmentError(409, "SHIPMENT_QUOTE_SCOPE_MISMATCH", "Không xác minh được cùng môi trường, shop hoặc kho gửi với báo giá đã chốt.");
  }
  if (quote.provider !== "GHN" || quote.service_type_id !== 2 || !readGhnId(quote.service_id)
      || !integer(quote.fee, 0, Number.MAX_SAFE_INTEGER) || amountInXu(quote.fee) !== amountInXu(order.phi_van_chuyen)
      || !object(quote.parcel)) throw invalidQuote();

  const { quantity, weight, length, width, height, insurance_value } = quote.parcel;
  if (!integer(quantity, 1, Number.MAX_SAFE_INTEGER) || !integer(weight, 1, 19_999)
      || ![length, width, height].every(value => integer(value, 1, 200))
      || !integer(insurance_value, 0, 5_000_000)) throw invalidQuote();

  const items = [];
  let itemQuantity = 0;
  for (const item of details) {
    if (!text(item.ten_san_pham, 512) || !integer(item.so_luong, 1, 2_147_483_647)) throw invalidQuote();
    items.push({ name: item.ten_san_pham, quantity: item.so_luong, ...(text(item.sku, 100) && { code: item.sku }) });
    itemQuantity += item.so_luong;
  }
  if (itemQuantity !== quantity) throw invalidQuote();

  return {
    ...config.sender, ...receiver(address), client_order_code: clientCode, items,
    payment_type_id: 1, required_note: config.requiredNote, cod_amount: codAmount(order, payments),
    service_type_id: quote.service_type_id, weight, length, width, height, insurance_value,
  };
}

async function verifyLocation({ version, provinceId, districtId, wardId, provinceName, districtName, wardName }) {
  try {
    const [province, district, wards] = await Promise.all([
      getProvince(version, provinceId),
      version === 1 ? getDistrict(provinceId, districtId) : null,
      getWards(version, provinceId, districtId),
    ]);
    return province.name === provinceName && (version === 2 || district.name === districtName)
      && wards.some(ward => ward.id === wardId && ward.name === wardName);
  } catch {
    return false;
  }
}

const unknown = (code) => ({ state: "UNKNOWN", code });
const failed = (code) => ({ state: "FAILED", code });
const invalidResponse = () => unknown("GHN_SHIPMENT_INVALID_RESPONSE");
const iso = (value) => {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(value);
  const day = new Date(value.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(+date) || !Number.isFinite(+day) || day.toISOString().slice(0, 10) !== value.slice(0, 10)) return null;
  return date.toISOString().slice(0, 19).replace("T", " ");
};

function created(data, eta, createdAt = null, status = null) {
  if (!object(data) || typeof data.order_code !== "string" || !/^[A-Z0-9][A-Z0-9-]{3,49}$/.test(data.order_code)
      || (data.total_fee != null && !integer(data.total_fee, 0, MAX_FEE))) return invalidResponse();
  return { state: "CREATED", orderCode: data.order_code, fee: data.total_fee ?? null, eta, createdAt, status };
}

async function request(config, path, { payload, params, prefix = PATH }) {
  const url = new URL(config.baseUrl + prefix + path);
  if (params) url.search = new URLSearchParams(params);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: payload ? "POST" : "GET",
      headers: { Token: config.token, ShopId: String(config.shopId), ...(payload && { "Content-Type": "application/json" }) },
      ...(payload && { body: JSON.stringify(payload) }),
      redirect: "error", signal,
    });
    const body = await response.json().catch(error => {
      if (signal.aborted) throw error;
      return null;
    });
    return { http: response.status, body };
  } catch {
    return { error: unknown(signal.aborted ? "GHN_SHIPMENT_TIMEOUT" : "GHN_SHIPMENT_UNAVAILABLE") };
  }
}

export async function createGhnShipment(config, payload, address) {
  // Catalog reads must use the same staging identity captured for this attempt.
  const current = readGhnConfig();
  if (!current || current.shopId !== config.shopId || current.baseUrl !== config.baseUrl || current.token !== config.token) {
    return failed("GHN_SHIPMENT_PICKUP_UNVERIFIED");
  }
  const [pickupVerified, recipientVerified] = await Promise.all([
    verifyLocation({
      version: 1, provinceId: config.provinceId, districtId: config.districtId, wardId: config.wardCode,
      provinceName: payload.from_province_name, districtName: payload.from_district_name, wardName: payload.from_ward_name,
    }),
    verifyLocation({
      version: address.ghn_address_version, provinceId: readGhnId(address.ghn_province_id),
      districtId: readGhnId(address.ghn_district_id),
      wardId: payload.is_new_to_address ? readGhnId(address.ghn_ward_id_v2) : readWardCode(address.ghn_ward_code),
      provinceName: payload.to_province_name, districtName: payload.to_district_name, wardName: payload.to_ward_name,
    }),
  ]);
  if (!pickupVerified) return failed("GHN_SHIPMENT_PICKUP_UNVERIFIED");
  if (!recipientVerified) return failed("GHN_SHIPMENT_ADDRESS_UNVERIFIED");

  const { http, body, error } = await request(config, "/create", { payload });
  if (error) return error;
  if (http === 200 && body?.code === 200) {
    const data = body.data;
    const eta = iso(data?.expected_delivery_time);
    if ((data?.expected_delivery_time != null && !eta)
        || (data?.shop_id != null && data.shop_id !== config.shopId)
        || (data?.client_order_code != null && data.client_order_code !== payload.client_order_code)) return invalidResponse();
    const accepted = created(data, eta);
    if (accepted.state !== "CREATED") return accepted;
    // The documented Create response does not carry shop, reference, or payment identity.
    const confirmed = await readGhnShipment(config, {
      client_order_code: payload.client_order_code, ghn_order_code: accepted.orderCode,
      payment_type_id: payload.payment_type_id, cod_amount: payload.cod_amount,
    }, false);
    if (confirmed.state !== "CREATED") return confirmed;
    return { ...confirmed, fee: confirmed.fee ?? accepted.fee, eta: confirmed.eta ?? accepted.eta };
  }
  if (http === 400 && body?.code === 400 && body.data === null && (
    DOCUMENTED_REJECTIONS.has(body.code_message)
    || (body.code_message === "USER_ERR_COMMON" && body.message === "Sai thông tin Required Note")
  )) return unknown("GHN_SHIPMENT_REJECTION_UNVERIFIED");

  // Duplicates, gateway and undocumented errors may arrive after a write.
  return unknown(http === 200 ? "GHN_SHIPMENT_INVALID_RESPONSE" : "GHN_SHIPMENT_UNCERTAIN");
}

async function readGhnShipment(config, shipment, byOrderCode, allowEmptyCancelledReference = false) {
  const { http, body, error } = await request(config, byOrderCode ? "/detail" : "/detail-by-client-code", {
    params: byOrderCode ? { order_code: shipment.ghn_order_code } : { client_order_code: shipment.client_order_code },
  });
  if (error) return error;
  if (http === 400 && body?.code === 400 && body.data === null && typeof body.message === "string"
      && /^(?:Lỗi gọi API: corev2_tenant_order_detail(?:_by_client_order_code)? - )?Đơn hàng không tồn tại[.!]?$/iu.test(body.message.trim())) {
    return unknown("GHN_SHIPMENT_NOT_FOUND");
  }
  if (http !== 200) return unknown("GHN_SHIPMENT_UNCERTAIN");
  if (body?.code !== 200 || !object(body.data)) return invalidResponse();

  const data = body.data;
  const emptyCancelledReference = allowEmptyCancelledReference && byOrderCode
    && data.status === "cancel" && data.client_order_code === "";
  if ((!emptyCancelledReference && data.client_order_code !== shipment.client_order_code) || data.shop_id !== config.shopId
      || (shipment.ghn_order_code && data.order_code !== shipment.ghn_order_code)
      || data.payment_type_id !== shipment.payment_type_id || data.cod_amount !== Number(shipment.cod_amount)) {
    return unknown("GHN_SHIPMENT_IDENTITY_MISMATCH");
  }
  const eta = iso(data.leadtime);
  const createdAt = iso(data.created_date);
  if (!GHN_STATUSES.has(data.status) || (data.leadtime != null && !eta) || (data.created_date != null && !createdAt)) {
    return invalidResponse();
  }
  return created(data, eta, createdAt, data.status);
}

export async function lookupGhnShipment(config, shipment, { refreshFee = true, allowEmptyCancelledReference = false } = {}) {
  const result = await readGhnShipment(config, shipment, Boolean(shipment.ghn_order_code), allowEmptyCancelledReference);
  if (!refreshFee || result.state !== "CREATED" || result.fee !== null) return result;

  // Detail may omit the total. A failed fee lookup does not invalidate a verified waybill.
  const fees = await request(config, "/soc", { params: { order_code: result.orderCode } });
  const fee = fees.body?.data;
  if (fees.http === 200 && fees.body?.code === 200 && fee?.order_code === result.orderCode
      && integer(fee.detail?.total, 0, MAX_FEE)) result.fee = fee.detail.total;
  return result;
}

export async function cancelGhnShipment(config, orderCode) {
  const { http, body, error } = await request(config, "/cancel", {
    prefix: "/v2/switch-status", payload: { order_codes: [orderCode] },
  });
  if (error) return error;
  if (http !== 200 || body?.code !== 200) return unknown("GHN_CANCEL_UNCERTAIN");
  if (!Array.isArray(body.data) || body.data.length !== 1 || body.data[0]?.order_code !== orderCode
      || typeof body.data[0].result !== "boolean") return unknown("GHN_CANCEL_INVALID_RESPONSE");
  return { accepted: body.data[0].result };
}

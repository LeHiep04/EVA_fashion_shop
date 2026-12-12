import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { ShippingAddressError } from "../utils/shipping-address-error.js";

const GHN_ROOT = "/shiip/public-api";
export const GHN_STAGING_BASE_URL = `https://dev-online-gateway.ghn.vn${GHN_ROOT}`;
const PRODUCTION_BASE_URL = `https://online-gateway.ghn.vn${GHN_ROOT}`;
const PAGE_SIZE = 200;
const TTL_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 3000;
const MAX_ATTEMPTS = 2;
const cache = new Map();
const pending = new Map();

export function readGhnId(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d{1,10}$/.test(value))) {
    return null;
  }
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= 4294967295 ? id : null;
}

export function invalidLocation(message) {
  return new ShippingAddressError(400, "INVALID_ADDRESS_LOCATION", message);
}

export function readGhnConfig() {
  const environment = process.env.GHN_ENVIRONMENT ?? "STAGING";
  const stagingToken = process.env.GHN_TOKEN?.trim();
  const stagingUrl = (process.env.GHN_API_URL?.trim() || GHN_STAGING_BASE_URL).replace(/\/+$/, "");
  if (stagingUrl !== GHN_STAGING_BASE_URL) return null;
  if (environment === "PRODUCTION" && process.env.GHN_PRODUCTION_ENABLED === "true") {
    const token = process.env.GHN_PRODUCTION_TOKEN?.trim();
    const shopId = readGhnId(process.env.GHN_PRODUCTION_SHOP_ID);
    if (!/^[\x21-\x7e]+$/.test(token ?? "") || token === stagingToken || !shopId) return null;
    return { token, shopId, baseUrl: PRODUCTION_BASE_URL, environment };
  }
  if (environment !== "STAGING") return null;
  const shopId = readGhnId(process.env.GHN_SHOP_ID);
  return /^[\x21-\x7e]+$/.test(stagingToken ?? "") && shopId
    ? { token: stagingToken, shopId, baseUrl: GHN_STAGING_BASE_URL, environment }
    : null;
}

export function sameGhnConnection(left, right) {
  return Boolean(left && left.baseUrl === right.baseUrl && left.shopId === right.shopId && left.token === right.token);
}

export function ghnWritesEnabled(config) {
  return config.environment === "STAGING"
    || (config.environment === "PRODUCTION" && process.env.GHN_PRODUCTION_WRITE_ENABLED === "true");
}

export function isGhnCatalogConfigured() {
  return Boolean(readGhnConfig());
}

const catalogUnavailable = () => new ShippingAddressError(
  502, "GHN_CATALOG_UNAVAILABLE", "Không thể tải danh mục địa chỉ GHN. Vui lòng thử lại.",
);
const invalidResponse = () => new ShippingAddressError(
  502, "GHN_CATALOG_INVALID_RESPONSE", "Danh mục địa chỉ GHN trống hoặc không hợp lệ. Vui lòng thử lại.",
);
const isTemporary = (status) => status === 408 || status === 429 || (status >= 500 && status <= 599);

async function fetchCatalog(config, path, params) {
  const url = new URL(config.baseUrl + path);
  url.search = new URLSearchParams(params);
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        headers: { Token: config.token, ShopId: String(config.shopId) },
        redirect: "error",
        signal,
      });
      const body = await response.json().catch((error) => {
        if (signal.aborted) throw error;
        return null;
      });
      const code = Number(body?.code);
      if ((response.ok && isTemporary(code)) || (!response.ok && isTemporary(response.status))) {
        if (attempt === MAX_ATTEMPTS) throw catalogUnavailable();
      } else {
        if (!response.ok || (body?.code != null && code !== 200)) throw catalogUnavailable();
        if (code !== 200 || !Array.isArray(body?.data)) throw invalidResponse();
        return body.data;
      }
    } catch (error) {
      if (error instanceof ShippingAddressError) throw error;
      if (attempt === MAX_ATTEMPTS) {
        if (signal.aborted) {
          throw new ShippingAddressError(504, "GHN_CATALOG_TIMEOUT", "GHN phản hồi quá chậm. Vui lòng thử lại.");
        }
        throw catalogUnavailable();
      }
    }
    await delay(200);
  }
}

function item(id, name) {
  if (id == null || typeof name !== "string" || !name.trim() || [...name].length > 120) {
    throw invalidResponse();
  }
  return { id, name };
}

function legacyParent(entry, key, expected) {
  // The legacy endpoints are scoped by the request parameter. GHN's documented
  // response examples omit the parent field, but when present it must agree.
  if (entry?.[key] != null && readGhnId(entry[key]) !== expected) throw invalidResponse();
}

function currentItem(entry, type, parentId) {
  const status = Number(entry?.status);
  if (entry?.type !== type || readGhnId(entry?.parent_id) !== parentId || ![1, 2, 10].includes(status)) {
    throw invalidResponse();
  }
  return status === 1 ? item(readGhnId(entry._id), entry.name) : null;
}

export function readWardCode(value) {
  return typeof value === "string" && /^[A-Za-z0-9]{1,20}$/.test(value) ? value : null;
}

async function getCatalog(config, path, params, normalize, paginated = false) {
  if (!config) {
    throw new ShippingAddressError(503, "GHN_CATALOG_NOT_CONFIGURED", "Danh mục địa chỉ GHN chưa được cấu hình.");
  }
  const credential = createHash("sha256").update(config.token).digest("hex");
  const key = `${config.baseUrl}:${config.shopId}:${credential}:${path}?${new URLSearchParams(params)}`;
  const cached = cache.get(key);
  if (cached?.expiresAt > Date.now()) return cached.items;
  if (pending.has(key)) return pending.get(key);

  const request = (async () => {
    const items = new Map();
    // GHN currently documents at most 168 wards per province. Follow a full
    // page defensively if this changes, while bounding malformed pagination.
    for (let page = 0; page < 5; page += 1) {
      const data = await fetchCatalog(config, path, paginated
        ? { ...params, offset: String(page * PAGE_SIZE), limit: String(PAGE_SIZE) }
        : params);
      for (const entry of data) {
        const normalized = normalize(entry);
        if (!normalized) continue;
        if (items.has(normalized.id)) throw invalidResponse();
        items.set(normalized.id, normalized);
      }
      if (!paginated || data.length < PAGE_SIZE) {
        if (!items.size) throw invalidResponse();
        const result = [...items.values()];
        cache.set(key, { items: result, expiresAt: Date.now() + TTL_MS });
        return result;
      }
    }
    throw invalidResponse();
  })();
  pending.set(key, request);
  try {
    return await request;
  } finally {
    pending.delete(key);
  }
}

export function getProvinces(version, config = readGhnConfig()) {
  if (version === 2) {
    return getCatalog(config, "/v3/master-data/province/all", {}, (entry) => currentItem(entry, "province", 1), true);
  }
  if (version === 1) {
    return getCatalog(config, "/master-data/province", {}, (entry) => item(readGhnId(entry?.ProvinceID), entry?.ProvinceName));
  }
  throw invalidLocation("Phiên bản địa chỉ phải là 1 hoặc 2.");
}

export async function getProvince(version, provinceId, config = readGhnConfig()) {
  const id = readGhnId(provinceId);
  if (!id) throw invalidLocation("Mã tỉnh/thành phố không hợp lệ.");
  const result = (await getProvinces(version, config)).find((entry) => entry.id === id);
  if (!result) throw invalidLocation("Tỉnh/thành phố không thuộc danh mục đã chọn.");
  return result;
}

export async function getDistricts(provinceId, config = readGhnConfig()) {
  const { id } = await getProvince(1, provinceId, config);
  return getCatalog(config, "/master-data/district", { province_id: String(id) }, (entry) => {
    legacyParent(entry, "ProvinceID", id);
    return item(readGhnId(entry?.DistrictID), entry?.DistrictName);
  });
}

export async function getDistrict(provinceId, districtId, config = readGhnConfig()) {
  const id = readGhnId(districtId);
  if (!id) throw invalidLocation("Mã quận/huyện không hợp lệ.");
  const result = (await getDistricts(provinceId, config)).find((entry) => entry.id === id);
  if (!result) throw invalidLocation("Quận/huyện không thuộc tỉnh/thành phố đã chọn.");
  return result;
}

export async function getWards(version, provinceId, districtId, config = readGhnConfig()) {
  if (version === 2) {
    if (districtId != null) throw invalidLocation("Địa chỉ hai cấp không có quận/huyện.");
    const { id } = await getProvince(version, provinceId, config);
    return getCatalog(config, "/v3/master-data/ward/all-by-province-id", { province_id: String(id) },
      (entry) => currentItem(entry, "ward", id), true);
  }
  if (version !== 1) throw invalidLocation("Phiên bản địa chỉ phải là 1 hoặc 2.");
  const { id } = await getDistrict(provinceId, districtId, config);
  return getCatalog(config, "/master-data/ward", { district_id: String(id) }, (entry) => {
    legacyParent(entry, "DistrictID", id);
    return item(readWardCode(entry?.WardCode), entry?.WardName);
  });
}

import { createHash } from "node:crypto";
import { getDistrict, getProvince, getWards, readGhnId, readWardCode } from "./ghn.service.js";

function text(value, limit) {
  return value && !/\p{Cc}/u.test(value) && [...value].length <= limit;
}

// Push only non-secret pickup identifiers into the existing quote JSON.
export function readGhnPickup(config, forShipment = false) {
  const production = config.environment === "PRODUCTION";
  const configuredVersion = production ? process.env.GHN_PRODUCTION_FROM_ADDRESS_VERSION : "1";
  if (configuredVersion !== "1" && configuredVersion !== "2") return null;
  const version = Number(configuredVersion);
  const from = key => process.env[(production ? "GHN_PRODUCTION_FROM_" : "GHN_SHIPMENT_FROM_") + key]?.trim();
  if (production && (version === 1 ? from("WARD_ID_V2") : from("DISTRICT_ID") || from("WARD_CODE") || from("DISTRICT_NAME"))) return null;
  const districtId = version === 1 && readGhnId(production ? from("DISTRICT_ID") : process.env.GHN_FROM_DISTRICT_ID);
  const wardId = version === 1 ? readWardCode(production ? from("WARD_CODE") : process.env.GHN_FROM_WARD_CODE)
    : readGhnId(from("WARD_ID_V2"));
  if (!wardId || (version === 1 && !districtId)) return null;
  const codes = version === 1 ? { district_id: districtId, ward_code: wardId } : { ward_id_v2: wardId };
  const snapshot = { shop_id: config.shopId, ...codes };
  if (!forShipment && !production) return { version, districtId, wardId, snapshot };

  const provinceId = readGhnId(from("PROVINCE_ID"));
  const name = from("NAME");
  const phone = from("PHONE");
  const street = from("ADDRESS");
  const provinceName = from("PROVINCE_NAME");
  const districtName = version === 1 ? from("DISTRICT_NAME") : undefined;
  const wardName = from("WARD_NAME");
  const locationNames = version === 1 ? [wardName, districtName, provinceName] : [wardName, provinceName];
  if (!provinceId || !text(name, 120) || !/^0[35789]\d{8}$/.test(phone ?? "")
      || ![street, ...locationNames].every(value => text(value, 255))) return null;
  const address = [street, ...locationNames].join(", ");
  if (!text(address, 1024)) return null;
  if (production) {
    Object.assign(snapshot, { address_version: version, province_id: provinceId,
      address_fingerprint: createHash("sha256").update(address.normalize("NFC")).digest("hex") });
  }
  return {
    version, districtId, wardId, snapshot,
    location: { version, provinceId, districtId: districtId || undefined, wardId, provinceName, districtName, wardName },
    sender: {
      from_name: name, from_phone: phone, from_address: address, from_ward_name: wardName,
      from_province_name: provinceName, is_new_from_address: version === 2,
      ...(version === 1 && { from_district_name: districtName }),
    },
  };
}

export function matchesGhnPickup(saved, current) {
  return saved != null && Object.entries(current).every(([key, value]) => saved[key] === value);
}

export async function verifyGhnLocation(config, { version, provinceId, districtId, wardId, provinceName, districtName, wardName }) {
  try {
    const [province, district, wards] = await Promise.all([
      getProvince(version, provinceId, config),
      version === 1 ? getDistrict(provinceId, districtId, config) : null,
      getWards(version, provinceId, districtId, config),
    ]);
    return province.name === provinceName && (version === 2 || district.name === districtName)
      && wards.some(ward => ward.id === wardId && ward.name === wardName);
  } catch {
    return false;
  }
}

const normalizeAddress = value => value.normalize("NFC").trim().toLocaleLowerCase("vi")
  .replace(/\s+/g, " ").replace(/\s*,\s*/g, ",");

async function verifyProductionShop(config, pickup) {
  let offset = 0;
  for (let page = 0; page < 10; page++) {
    const url = new URL(config.baseUrl + "/v2/shop/all");
    url.search = new URLSearchParams({ offset: String(offset), limit: "50" });
    const response = await fetch(url, { headers: { Token: config.token }, redirect: "error", signal: AbortSignal.timeout(3000) });
    const body = await response.json();
    const shops = body?.data?.shops;
    if (!response.ok || body?.code !== 200 || !Array.isArray(shops)) return false;
    const shop = shops.find(row => row?._id === config.shopId);
    if (shop) {
      if (shop.status !== 1) return false;
      if (pickup.version === 1) return shop.district_id === pickup.districtId && shop.ward_code === pickup.wardId;
      // The documented shop response has no two-level ward ID to compare.
      return typeof shop.address === "string" && normalizeAddress(shop.address) === normalizeAddress(pickup.sender.from_address);
    }
    const next = body.data.last_offset;
    if (!shops.length || !Number.isSafeInteger(next) || next <= offset) return false;
    offset = next;
  }
  return false;
}

export async function verifyGhnPickup(config, pickup) {
  try {
    if (config.environment === "PRODUCTION" && !await verifyProductionShop(config, pickup)) return false;
    return await verifyGhnLocation(config, pickup.location);
  } catch {
    return false;
  }
}

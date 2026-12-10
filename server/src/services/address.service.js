
import db from "../config/database.js";
import {
  getDistrict,
  getProvince,
  getWards,
  invalidLocation,
  isGhnCatalogConfigured,
  readGhnId,
  readWardCode,
} from "./ghn.service.js";
import { ShippingAddressError } from "../utils/shipping-address-error.js";
import { readOrderId } from "../utils/order-id.js";

const administrativeColumns = [
  "ghn_province_id", "ghn_district_id", "ghn_ward_code", "ghn_ward_id_v2", "ghn_address_version",
];
const coordinateColumns = ["latitude", "longitude"];
const shippingColumns = [...administrativeColumns, ...coordinateColumns];
const addressNotFound = () => new ShippingAddressError(404, "ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ.");
const invalidAddress = (message) => new ShippingAddressError(400, "INVALID_ADDRESS", message);

export function isStandardizedAddress(row) {
  return row.ghn_address_version === 1 || row.ghn_address_version === 2;
}

export function canRequireStandardizedAddress() {
  return process.env.GHN_ADDRESS_ENFORCEMENT === "true" && isGhnCatalogConfigured();
}

export async function hasShippingAddressSchema() {
  const [[result]] = await db.query(
    `SELECT COUNT(*) AS matched FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'dia_chi'
       AND IS_NULLABLE = 'YES'
       AND COLUMN_NAME IN (${[...shippingColumns, "quan_huyen"].map(() => "?").join(", ")})`,
    [...shippingColumns, "quan_huyen"]
  );
  return Number(result.matched) === shippingColumns.length + 1;
}

const customerNotFound = () => new ShippingAddressError(404, "CUSTOMER_NOT_FOUND", "Không tìm thấy thông tin khách hàng.");

export const getCustomerId = async (ma_tk, exact = false) => {
  const accountId = exact ? readOrderId(ma_tk) : ma_tk;
  if (exact && !accountId) throw new ShippingAddressError(401, "AUTH_INVALID", "Thông tin xác thực không hợp lệ.");
  const [rows] = await db.query(
    exact ? "SELECT CAST(ma_kh AS CHAR) AS ma_kh FROM khach_hang WHERE ma_tk = CAST(? AS UNSIGNED) LIMIT 1"
      : "SELECT ma_kh FROM khach_hang WHERE ma_tk = ? LIMIT 1",
    [accountId]
  );
  if (!rows.length) throw customerNotFound();
  return rows[0].ma_kh;
};

export async function lockCustomerForAddressWrites(connection, ma_kh) {
  // Checkout also takes this lock before locking an address or inserting an order.
  const [rows] = await connection.query("SELECT ma_kh FROM khach_hang WHERE ma_kh = CAST(? AS UNSIGNED) FOR UPDATE", [ma_kh]);
  if (!rows.length) throw customerNotFound();
}

async function withAddressTransaction(ma_kh, mutate) {
  const connection = await db.getConnection();
  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();
    await lockCustomerForAddressWrites(connection, ma_kh);
    const result = await mutate(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function lockAddresses(connection, ma_kh, includeLocation = false) {
  const projection = includeLocation ? ", ghn_address_version, tinh_thanh, quan_huyen, phuong_xa" : "";
  const [rows] = await connection.query(
    `SELECT ma_dia_chi, mac_dinh${projection} FROM dia_chi
     WHERE ma_kh = ? ORDER BY ma_dia_chi DESC FOR UPDATE`,
    [ma_kh]
  );
  return rows;
}

function preferredDefault(rows) {
  return (rows.find((row) => row.mac_dinh === 1) ?? rows[0])?.ma_dia_chi;
}

async function keepOnlyDefault(connection, ma_kh, ma_dia_chi) {
  if (ma_dia_chi === undefined) return;
  await connection.query(
    `UPDATE dia_chi SET mac_dinh = (ma_dia_chi = ?)
     WHERE ma_kh = ? AND mac_dinh <> (ma_dia_chi = ?)`,
    [ma_dia_chi, ma_kh, ma_dia_chi]
  );
}

function addressText(value, limit, label) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || [...text].length > limit || /\p{Cc}/u.test(text)) {
    throw invalidAddress(`${label} phải có từ 1 đến ${limit} ký tự hợp lệ.`);
  }
  return text;
}

function readCoordinates({ latitude, longitude }) {
  if (latitude == null && longitude == null) return { latitude: null, longitude: null };
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
      || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw invalidAddress("Vĩ độ và kinh độ phải được cung cấp cùng nhau và nằm trong phạm vi hợp lệ.");
  }
  return { latitude, longitude };
}

function readLegacyLocation(data) {
  return {
    tinh_thanh: addressText(data.tinh_thanh, 120, "Tỉnh/thành phố"),
    quan_huyen: addressText(data.quan_huyen, 120, "Quận/huyện"),
    phuong_xa: addressText(data.phuong_xa, 120, "Phường/xã"),
  };
}

async function verifyLocation(data) {
  const version = data.ghn_address_version;
  const provinceId = readGhnId(data.ghn_province_id);
  const districtId = readGhnId(data.ghn_district_id);
  const wardId = version === 2 ? readGhnId(data.ghn_ward_id_v2) : readWardCode(data.ghn_ward_code);
  if (version !== 1 && version !== 2) {
    throw invalidLocation("Vui lòng chọn phiên bản và đơn vị hành chính từ danh mục GHN.");
  }
  if (!provinceId || !wardId
      || (version === 1 && (!districtId || data.ghn_ward_id_v2 != null))
      || (version === 2 && (data.ghn_district_id != null || data.ghn_ward_code != null))) {
    throw invalidLocation("Mã hành chính không đầy đủ hoặc không phù hợp với phiên bản địa chỉ.");
  }

  const province = await getProvince(version, provinceId);
  const district = version === 1 ? await getDistrict(province.id, districtId) : null;
  const wards = await getWards(version, province.id, district?.id);
  const ward = wards.find((entry) => entry.id === wardId);
  if (!ward) throw invalidLocation("Phường/xã không thuộc đơn vị hành chính đã chọn.");

  return {
    tinh_thanh: province.name,
    quan_huyen: district?.name ?? null,
    phuong_xa: ward.name,
    ghn_province_id: province.id,
    ghn_district_id: district?.id ?? null,
    ghn_ward_code: version === 1 ? ward.id : null,
    ghn_ward_id_v2: version === 2 ? ward.id : null,
    ghn_address_version: version,
  };
}

async function prepareAddress(data, schemaReady, catalogConfigured) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw invalidAddress("Vui lòng nhập thông tin địa chỉ.");
  }
  const contact = {
    nguoi_nhan: addressText(data.nguoi_nhan, 120, "Tên người nhận"),
    so_dien_thoai: addressText(data.so_dien_thoai, 20, "Số điện thoại"),
    dia_chi_chi_tiet: addressText(data.dia_chi_chi_tiet, 255, "Địa chỉ chi tiết"),
  };
  if (!/\p{L}/u.test(contact.nguoi_nhan)) throw invalidAddress("Tên người nhận không hợp lệ.");
  if (!/^\+?[0-9 ().-]+$/.test(contact.so_dien_thoai)
      || !/^\d{9,15}$/.test(contact.so_dien_thoai.replace(/\D/g, ""))) {
    throw invalidAddress("Số điện thoại không hợp lệ.");
  }

  const coordinates = readCoordinates(data);
  if (!schemaReady && (coordinates.latitude !== null || administrativeColumns.some((key) => data[key] != null))) {
    throw new ShippingAddressError(409, "ADDRESS_SCHEMA_NOT_READY", "Hệ thống chưa hỗ trợ lưu mã GHN hoặc tọa độ.");
  }
  if (schemaReady && !catalogConfigured && administrativeColumns.some((key) => data[key] != null)) {
    throw new ShippingAddressError(503, "GHN_CATALOG_NOT_CONFIGURED", "Danh mục địa chỉ GHN chưa được cấu hình.");
  }
  if (schemaReady && (data.latitude !== undefined || data.longitude !== undefined)) {
    Object.assign(contact, coordinates);
  }
  return schemaReady && catalogConfigured ? { ...contact, ...await verifyLocation(data) } : contact;
}

function addressId(value) {
  if ((typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value)))
      || !Number.isSafeInteger(Number(value)) || Number(value) <= 0) {
    throw invalidAddress("Mã địa chỉ không hợp lệ.");
  }
  return Number(value);
}

export const getAddresses = async (ma_tk) => {
  const ma_kh = await getCustomerId(ma_tk);
  const schemaReady = await hasShippingAddressSchema();
  const catalogConfigured = isGhnCatalogConfigured();
  const projection = schemaReady ? `, ${shippingColumns.join(", ")}` : "";
  const [rows] = await db.query(
    `SELECT ma_dia_chi, nguoi_nhan, so_dien_thoai,
            dia_chi_chi_tiet, phuong_xa, quan_huyen,
            tinh_thanh, mac_dinh${projection}
     FROM dia_chi
     WHERE ma_kh = ?
     ORDER BY mac_dinh DESC, ma_dia_chi DESC`,
    [ma_kh]
  );
  const data = rows.map((row) => ({
    ...Object.fromEntries(shippingColumns.map((column) => [column, null])),
    ...row,
    latitude: row.latitude == null ? null : Number(row.latitude),
    longitude: row.longitude == null ? null : Number(row.longitude),
    is_standardized: isStandardizedAddress(row),
  }));
  return {
    data,
    capabilities: {
      schema_ready: schemaReady,
      catalog_configured: catalogConfigured,
      require_standardized: schemaReady && canRequireStandardizedAddress(),
    },
  };
};

export const createAddress = async (ma_tk, data) => {
  const ma_kh = await getCustomerId(ma_tk);
  const fields = await prepareAddress(data, await hasShippingAddressSchema(), isGhnCatalogConfigured());
  if (!isStandardizedAddress(fields)) Object.assign(fields, readLegacyLocation(data));

  return withAddressTransaction(ma_kh, async (connection) => {
    const rows = await lockAddresses(connection, ma_kh);
    const currentDefault = rows.find((row) => row.mac_dinh === 1);
    const selectNew = !currentDefault || Boolean(data.mac_dinh);
    const values = { ma_kh, ...fields, mac_dinh: selectNew ? 1 : 0 };
    const columns = Object.keys(values);
    const [result] = await connection.query(
      `INSERT INTO dia_chi (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
      Object.values(values)
    );

    await keepOnlyDefault(connection, ma_kh, selectNew ? result.insertId : currentDefault.ma_dia_chi);
    return { ma_dia_chi: result.insertId };
  });
};

export const updateAddress = async (ma_tk, id, data) => {
  const ma_dia_chi = addressId(id);
  const ma_kh = await getCustomerId(ma_tk);
  const [owned] = await db.query(
    "SELECT ma_dia_chi FROM dia_chi WHERE ma_dia_chi = ? AND ma_kh = ?",
    [ma_dia_chi, ma_kh]
  );
  if (!owned.length) throw addressNotFound();

  const schemaReady = await hasShippingAddressSchema();
  const fields = await prepareAddress(data, schemaReady, isGhnCatalogConfigured());

  return withAddressTransaction(ma_kh, async (connection) => {
    const rows = await lockAddresses(connection, ma_kh, schemaReady);
    const current = rows.find((row) => row.ma_dia_chi === ma_dia_chi);
    if (!current) throw addressNotFound();
    if (!isStandardizedAddress(fields)) {
      if (!isStandardizedAddress(current)) {
        Object.assign(fields, readLegacyLocation(data));
      } else if (["tinh_thanh", "quan_huyen", "phuong_xa"].some((key) => data[key] !== undefined && data[key] !== current[key])) {
        throw new ShippingAddressError(503, "GHN_CATALOG_NOT_CONFIGURED", "Cần cấu hình GHN để thay đổi đơn vị hành chính.");
      }
    }

    let nextDefault = preferredDefault(rows);
    if (data.mac_dinh !== undefined) {
      if (data.mac_dinh) {
        nextDefault = ma_dia_chi;
      } else if (current.mac_dinh === 1) {
        const replacement = rows.find((row) => row.ma_dia_chi !== ma_dia_chi && row.mac_dinh === 1);
        if (!replacement) {
          throw new ShippingAddressError(409, "DEFAULT_ADDRESS_REQUIRED", "Hãy đặt một địa chỉ khác làm mặc định trước khi bỏ chọn địa chỉ này.");
        }
        nextDefault = replacement.ma_dia_chi;
      }
    }

    await connection.query(
      `UPDATE dia_chi SET ${Object.keys(fields).map((key) => `${key} = ?`).join(", ")}
       WHERE ma_dia_chi = ? AND ma_kh = ?`,
      [...Object.values(fields), ma_dia_chi, ma_kh]
    );

    await keepOnlyDefault(connection, ma_kh, nextDefault);
    return { ma_dia_chi };
  });
};

export const deleteAddress = async (ma_tk, id) => {
  const ma_dia_chi = addressId(id);
  const ma_kh = await getCustomerId(ma_tk);
  return withAddressTransaction(ma_kh, async (connection) => {
    const rows = await lockAddresses(connection, ma_kh);
    const current = rows.find((row) => row.ma_dia_chi === ma_dia_chi);
    if (!current) throw addressNotFound();

    await connection.query(
      "DELETE FROM dia_chi WHERE ma_dia_chi = ? AND ma_kh = ?",
      [ma_dia_chi, ma_kh]
    );

    const remaining = rows.filter((row) => row.ma_dia_chi !== ma_dia_chi);
    const nextDefault = current.mac_dinh === 1 ? remaining[0]?.ma_dia_chi : preferredDefault(remaining);
    await keepOnlyDefault(connection, ma_kh, nextDefault);
    return true;
  });
};

export const setDefaultAddress = async (ma_tk, id) => {
  const ma_dia_chi = addressId(id);
  const ma_kh = await getCustomerId(ma_tk);
  return withAddressTransaction(ma_kh, async (connection) => {
    const rows = await lockAddresses(connection, ma_kh);
    if (!rows.some((row) => row.ma_dia_chi === ma_dia_chi)) throw addressNotFound();
    await keepOnlyDefault(connection, ma_kh, ma_dia_chi);
    return true;
  });
};

import db from "../config/database.js";
import {
  calculateOrderPricing,
  createPricingError,
  getVoucherForPricing,
  normalizeCartItems,
} from "../services/cart-pricing.service.js";
import { getFlashSaleSchedule } from "../services/product-sale.service.js";

const getNumber = (value) =>
  typeof value === "number" || (typeof value === "string" && value.trim())
    ? Number(value)
    : NaN;

const isMoney = (value, min) => {
  const amount = getNumber(value);
  return Number.isFinite(amount) && amount >= min && amount <= 9999999999999.99
    && Number(amount.toFixed(2)) === amount;
};

const isFlag = (value) => [0, 1, false, true].includes(value);
const isId = (value) => Number.isSafeInteger(value) && value > 0;
const maxCampaignDate = Date.UTC(3001, 0, 1);

const voucherTimes = `
  UNIX_TIMESTAMP(v.ngay_bat_dau) * 1000 AS starts_at,
  UNIX_TIMESTAMP(v.ngay_ket_thuc) * 1000 AS ends_at`;

function serializeVoucher({ starts_at, ends_at, ngay_bat_dau, ngay_ket_thuc, ...voucher }) {
  return {
    ...voucher,
    ngay_bat_dau: starts_at == null ? ngay_bat_dau : new Date(Number(starts_at)).toISOString(),
    ngay_ket_thuc: ends_at == null ? ngay_ket_thuc : new Date(Number(ends_at)).toISOString(),
  };
}

async function voucherFields(data = {}) {
  const {
    ma_code, ten_voucher, loai_giam, gia_tri_giam, don_toi_thieu = 0,
    giam_toi_da = null, so_luong, ngay_bat_dau, ngay_ket_thuc,
    trang_thai = 1, is_flash_sale = 0, pham_vi_ap_dung = "ALL", ma_dm_ap_dung,
  } = data ?? {};
  const code = typeof ma_code === "string" ? ma_code.trim().toUpperCase() : "";
  const name = typeof ten_voucher === "string" ? ten_voucher.trim() : "";
  const quantity = getNumber(so_luong);
  const start = typeof ngay_bat_dau === "string" ? Date.parse(ngay_bat_dau) : NaN;
  const end = typeof ngay_ket_thuc === "string" ? Date.parse(ngay_ket_thuc) : NaN;
  const maxDiscount = giam_toi_da === "" ? null : giam_toi_da;

  if (!code || code.length > 50) throw createPricingError("Mã giảm giá không hợp lệ.");
  if (!name || name.length > 150) throw createPricingError("Tên chương trình không hợp lệ.");
  if (!["PERCENT", "FIXED"].includes(loai_giam)) throw createPricingError("Loại giảm giá không hợp lệ.");
  if (!isMoney(gia_tri_giam, 0.01) || (loai_giam === "PERCENT" && Number(gia_tri_giam) > 100)) {
    throw createPricingError("Giá trị giảm không hợp lệ. Phần trăm giảm tối đa là 100%.");
  }
  if (!isMoney(don_toi_thieu, 0)) throw createPricingError("Giá trị đơn tối thiểu không hợp lệ.");
  if (maxDiscount != null && !isMoney(maxDiscount, 0.01)) {
    throw createPricingError("Mức giảm tối đa không hợp lệ.");
  }
  if (!isId(quantity) || quantity > 4294967295) {
    throw createPricingError("Số lượng phải là số nguyên dương hợp lệ.");
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end >= maxCampaignDate
      || Math.floor(end / 1000) <= Math.floor(start / 1000)) {
    throw createPricingError("Thời gian bắt đầu và kết thúc không hợp lệ.");
  }
  if (!isFlag(trang_thai) || !isFlag(is_flash_sale)) {
    throw createPricingError("Trạng thái hoặc loại chương trình không hợp lệ.");
  }
  if (!["ALL", "CATEGORY"].includes(pham_vi_ap_dung)) {
    throw createPricingError("Phạm vi áp dụng không hợp lệ.");
  }

  let categoryId = null;
  if (pham_vi_ap_dung === "CATEGORY") {
    categoryId = getNumber(ma_dm_ap_dung);
    if (!isId(categoryId) || categoryId > 4294967295) {
      throw createPricingError("Vui lòng chọn danh mục áp dụng.");
    }
    const [categories] = await db.query(
      "SELECT ma_dm FROM danh_muc WHERE ma_dm = ? AND trang_thai = 1",
      [categoryId]
    );
    if (!categories.length) throw createPricingError("Danh mục không tồn tại hoặc đã bị ẩn.");
  }

  return {
    quantity,
    flashSale: Number(is_flash_sale),
    values: [
      code, name, loai_giam, Number(gia_tri_giam), Number(don_toi_thieu),
      maxDiscount == null ? null : Number(maxDiscount), quantity,
      Math.floor(start / 1000), Math.floor(end / 1000), Number(trang_thai), Number(is_flash_sale),
      pham_vi_ap_dung, categoryId,
    ],
  };
}

function handleWriteError(error, next) {
  if (error.code === "ER_DUP_ENTRY") {
    return next(createPricingError("Mã giảm giá đã tồn tại.", 409));
  }
  if (error.code === "ER_NO_REFERENCED_ROW_2") {
    return next(createPricingError("Danh mục áp dụng không còn tồn tại.", 409));
  }
  return next(error);
}

export const getActiveVouchers = async (req, res, next) => {
  try {
    const [rows] = await db.query(`
      SELECT v.*, dm.ten_dm, ${voucherTimes},
        TIMESTAMPDIFF(MICROSECOND, NOW(3), v.ngay_ket_thuc) / 1000 AS remaining_ms
      FROM voucher v
      LEFT JOIN danh_muc dm ON dm.ma_dm = v.ma_dm_ap_dung
      WHERE v.trang_thai = 1 AND v.is_flash_sale = 0
        AND v.ngay_bat_dau <= NOW() AND v.ngay_ket_thuc > NOW()
        AND v.da_su_dung < v.so_luong
      ORDER BY v.gia_tri_giam DESC, v.ma_voucher ASC
    `);
    return res.set("Cache-Control", "no-store").json({
      success: true,
      data: rows.map((row) => ({
        ...serializeVoucher(row), remaining_ms: Number(row.remaining_ms),
      })),
    });
  } catch (error) {
    next(error);
  }
};

export const getFeaturedFlashSale = async (req, res, next) => {
  try {
    return res.set("Cache-Control", "no-store").json({
      success: true,
      ...await getFlashSaleSchedule(),
    });
  } catch (error) {
    next(error);
  }
};

export const quoteCart = async (req, res, next) => {
  try {
    const data = await calculateOrderPricing(normalizeCartItems(req.body?.items));
    return res.set("Cache-Control", "no-store").json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const applyVoucher = async (req, res, next) => {
  try {
    const { code, items } = req.body ?? {};
    const cleanCode = typeof code === "string" ? code.trim().toUpperCase() : "";
    if (!cleanCode || cleanCode.length > 50) {
      throw createPricingError("Vui lòng nhập mã giảm giá hợp lệ.");
    }

    const normalizedItems = normalizeCartItems(items);
    const voucher = await getVoucherForPricing(db, { code: cleanCode });
    const data = await calculateOrderPricing(normalizedItems, { voucher });

    return res.set("Cache-Control", "no-store").json({
      success: true,
      message: "Áp dụng mã giảm giá thành công.",
      data: { ...data.voucher, ...data, tong_sau_giam: data.tong_tien },
    });
  } catch (error) {
    next(error);
  }
};

const statusSql = `CASE
  WHEN v.trang_thai = 0 THEN 'DISABLED'
  WHEN v.ngay_ket_thuc <= NOW() THEN 'EXPIRED'
  WHEN v.da_su_dung >= v.so_luong THEN 'EXHAUSTED'
  WHEN v.ngay_bat_dau > NOW() THEN 'UPCOMING'
  ELSE 'ACTIVE' END`;

const hasOrderHistory = (table) => `(
  EXISTS (SELECT 1 FROM don_hang WHERE don_hang.ma_voucher = ${table}.ma_voucher)
  OR EXISTS (SELECT 1 FROM chi_tiet_don_hang WHERE chi_tiet_don_hang.ma_flash_sale = ${table}.ma_voucher)
)`;

export const getAllVouchersAdmin = async (req, res, next) => {
  try {
    const { keyword = "", status = "ALL", type = "ALL" } = req.query;
    if (typeof keyword !== "string" || keyword.length > 150
        || !["ALL", "ACTIVE", "UPCOMING", "EXPIRED", "DISABLED", "EXHAUSTED"].includes(status)
        || !["ALL", "FLASH_SALE", "VOUCHER"].includes(type)) {
      throw createPricingError("Bộ lọc chương trình không hợp lệ.");
    }

    const conditions = [];
    const params = [];
    if (keyword.trim()) {
      conditions.push("(v.ma_code LIKE ? OR v.ten_voucher LIKE ?)");
      const search = `%${keyword.trim()}%`;
      params.push(search, search);
    }
    if (status !== "ALL") {
      conditions.push(`${statusSql} = ?`);
      params.push(status);
    }
    if (type !== "ALL") {
      conditions.push("v.is_flash_sale = ?");
      params.push(Number(type === "FLASH_SALE"));
    }

    const [rows] = await db.query(`
      SELECT v.*, dm.ten_dm, ${voucherTimes}, ${statusSql} AS campaign_status,
        ${hasOrderHistory("v")} AS has_orders,
        UNIX_TIMESTAMP(NOW(3)) * 1000 AS server_time
      FROM voucher v
      LEFT JOIN danh_muc dm ON dm.ma_dm = v.ma_dm_ap_dung
      ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
      ORDER BY v.ngay_bat_dau DESC, v.ma_voucher DESC
    `, params);

    return res.set("Cache-Control", "no-store").json({
      success: true,
      data: rows.map(({ server_time, ...row }) => ({
        ...serializeVoucher(row),
        remaining_ms: row.campaign_status === "ACTIVE" ? Math.max(0, Number(row.ends_at) - Number(server_time)) : 0,
        upcoming_ms: row.campaign_status === "UPCOMING" ? Math.max(0, Number(row.starts_at) - Number(server_time)) : 0,
      })),
    });
  } catch (error) {
    next(error);
  }
};

export const createVoucher = async (req, res, next) => {
  try {
    const { values } = await voucherFields(req.body);
    const [result] = await db.query(`
      INSERT INTO voucher
        (ma_code, ten_voucher, loai_giam, gia_tri_giam, don_toi_thieu, giam_toi_da,
         so_luong, ngay_bat_dau, ngay_ket_thuc, trang_thai, is_flash_sale,
         pham_vi_ap_dung, ma_dm_ap_dung, da_su_dung)
      VALUES (?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?), FROM_UNIXTIME(?), ?, ?, ?, ?, 0)
    `, values);

    return res.status(201).json({
      success: true,
      message: "Đã tạo chương trình giảm giá.",
      data: { ma_voucher: result.insertId },
    });
  } catch (error) {
    handleWriteError(error, next);
  }
};

export function validateVoucherId(req, res, next, id) {
  if (!/^\d+$/.test(id) || !isId(Number(id))) {
    return next(createPricingError("Mã chương trình không hợp lệ."));
  }
  return next();
}

export const updateVoucher = async (req, res, next) => {
  try {
    const { values, quantity, flashSale } = await voucherFields(req.body);
    const { id } = req.params;
    const [result] = await db.query(`
      UPDATE voucher
      SET ma_code = ?, ten_voucher = ?, loai_giam = ?, gia_tri_giam = ?,
        don_toi_thieu = ?, giam_toi_da = ?, so_luong = ?,
        ngay_bat_dau = FROM_UNIXTIME(?), ngay_ket_thuc = FROM_UNIXTIME(?),
        trang_thai = ?, is_flash_sale = ?, pham_vi_ap_dung = ?, ma_dm_ap_dung = ?
      WHERE ma_voucher = ? AND da_su_dung <= ?
        AND (is_flash_sale = ? OR (da_su_dung = 0 AND NOT ${hasOrderHistory("voucher")}))
    `, [...values, id, quantity, flashSale]);

    if (!result.affectedRows) {
      const [rows] = await db.query("SELECT da_su_dung FROM voucher WHERE ma_voucher = ?", [id]);
      if (!rows.length) throw createPricingError("Không tìm thấy chương trình giảm giá.", 404);
      if (Number(rows[0].da_su_dung) > quantity) {
        throw createPricingError("Số lượng voucher không được nhỏ hơn số lượt đã sử dụng.", 409);
      }
      throw createPricingError("Chương trình đã được sử dụng nên không thể đổi loại.", 409);
    }
    return res.json({ success: true, message: "Đã cập nhật chương trình giảm giá." });
  } catch (error) {
    handleWriteError(error, next);
  }
};

export const toggleVoucherStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const status = req.body?.trang_thai;
    if (status !== undefined && !isFlag(status)) {
      throw createPricingError("Trạng thái không hợp lệ.");
    }
    const [result] = status === undefined
      ? await db.query("UPDATE voucher SET trang_thai = 1 - trang_thai WHERE ma_voucher = ?", [id])
      : await db.query("UPDATE voucher SET trang_thai = ? WHERE ma_voucher = ?", [Number(status), id]);
    if (!result.affectedRows) throw createPricingError("Không tìm thấy chương trình giảm giá.", 404);
    const [[voucher]] = await db.query("SELECT trang_thai FROM voucher WHERE ma_voucher = ?", [id]);
    return res.json({ success: true, message: "Đã cập nhật trạng thái chương trình.", data: voucher });
  } catch (error) {
    next(error);
  }
};

export const deleteVoucher = async (req, res, next) => {
  try {
    const { id } = req.params;
    const [result] = await db.query(`
      DELETE FROM voucher WHERE ma_voucher = ? AND da_su_dung = 0
        AND NOT ${hasOrderHistory("voucher")}
    `, [id]);
    if (!result.affectedRows) {
      const [rows] = await db.query("SELECT 1 FROM voucher WHERE ma_voucher = ?", [id]);
      if (!rows.length) throw createPricingError("Không tìm thấy chương trình giảm giá.", 404);
      throw createPricingError("Chương trình đã được sử dụng. Bạn có thể tạm dừng chương trình.", 409);
    }
    return res.json({ success: true, message: "Đã xóa chương trình giảm giá." });
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      return next(createPricingError("Chương trình đã được sử dụng. Bạn có thể tạm dừng chương trình.", 409));
    }
    next(error);
  }
};

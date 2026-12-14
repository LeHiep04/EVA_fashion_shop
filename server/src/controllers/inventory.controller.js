
import db from "../config/database.js";
import { readOrderId, serializeOrderId } from "../utils/order-id.js";
import { readStockQuantity, readStockVersion, stockConflict, stockPreconditionRequired } from "../utils/stock-version.js";

// Lấy danh sách biến thể và tồn kho
export const getInventory = async (req, res, next) => {
  try {
    const keyword =
      typeof req.query.keyword === "string" ? req.query.keyword.trim() : "";

    const status =
      typeof req.query.status === "string" ? req.query.status : "ALL";

    let sql = `
      SELECT
        CAST(bt.ma_bien_the AS CHAR) AS ma_bien_the,
        bt.ma_sp,
        sp.ten_sp,
        bt.ma_mau,
        ms.ten_mau,
        ms.ma_hex,
        bt.ma_size,
        ks.ten_size,
        bt.sku,
        bt.so_luong_ton,
        CAST(bt.stock_version AS CHAR) AS stock_version,
        bt.gia_rieng,
        bt.trang_thai
      FROM bien_the_san_pham bt
      INNER JOIN san_pham sp ON bt.ma_sp = sp.ma_sp
      INNER JOIN mau_sac ms ON bt.ma_mau = ms.ma_mau
      INNER JOIN kich_thuoc ks ON bt.ma_size = ks.ma_size
      WHERE bt.trang_thai = 1
        AND (
          sp.ten_sp LIKE ?
          OR bt.sku LIKE ?
        )
    `;

    const search = `%${keyword}%`;
    const params = [search, search];

    if (status === "IN_STOCK") {
      sql += " AND bt.so_luong_ton > 5";
    } else if (status === "LOW_STOCK") {
      sql += " AND bt.so_luong_ton BETWEEN 1 AND 5";
    } else if (status === "OUT_OF_STOCK") {
      sql += " AND bt.so_luong_ton = 0";
    }

    sql += " ORDER BY sp.ten_sp ASC, ms.ten_mau ASC, ks.ten_size ASC";

    const [rows] = await db.query(sql, params);

    res.json({
      success: true,
      data: rows.map(row => ({ ...row, ma_bien_the: serializeOrderId(row.ma_bien_the) })),
    });
  } catch (error) {
    next(error);
  }
};

// Thống kê tồn kho
export const getInventoryStats = async (req, res, next) => {
  try {
    const [rows] = await db.query(`
      SELECT
        COUNT(*) AS tong_bien_the,
        COALESCE(
          SUM(CASE WHEN so_luong_ton > 5 THEN 1 ELSE 0 END), 0
        ) AS con_hang,
        COALESCE(
          SUM(CASE WHEN so_luong_ton BETWEEN 1 AND 5 THEN 1 ELSE 0 END), 0
        ) AS sap_het,
        COALESCE(
          SUM(CASE WHEN so_luong_ton = 0 THEN 1 ELSE 0 END), 0
        ) AS het_hang,
        COALESCE(SUM(so_luong_ton), 0) AS tong_so_luong
      FROM bien_the_san_pham
      WHERE trang_thai = 1
    `);

    res.json({
      success: true,
      data: rows[0],
    });
  } catch (error) {
    next(error);
  }
};

// Cập nhật số lượng tồn kho
export const updateInventory = async (req, res, next) => {
  try {
    const id = readOrderId(req.params.id);
    const quantity = readStockQuantity(req.body?.so_luong_ton);
    const version = readStockVersion(req.body?.stock_version);
    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Mã biến thể không hợp lệ.",
      });
    }

    if (quantity === null) {
      return res.status(400).json({
        success: false,
        message: "Số lượng tồn kho phải là số nguyên không âm.",
      });
    }
    if (version === null) throw stockPreconditionRequired();
    const [result] = await db.execute(`UPDATE bien_the_san_pham SET so_luong_ton = ?
      WHERE ma_bien_the = CAST(? AS UNSIGNED) AND trang_thai = 1 AND stock_version = CAST(? AS UNSIGNED)`,
    [quantity, id, version]);
    if (result.affectedRows !== 1) {
      const [[current]] = await db.execute("SELECT 1 FROM bien_the_san_pham WHERE ma_bien_the = CAST(? AS UNSIGNED) AND trang_thai = 1", [id]);
      if (current) throw stockConflict();
      return res.status(404).json({ success: false, message: "Không tìm thấy biến thể đang hoạt động." });
    }

    res.json({
      success: true,
      message: "Cập nhật tồn kho thành công.",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * [File]: inventory.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module inventory.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: getInventory, keyword, status, search, params, getInventoryStats, updateInventory, rawQuantity
 */

import db from "../config/database.js";

// Lấy danh sách biến thể và tồn kho
export const getInventory = async (req, res, next) => {
  try {
    const keyword =
      typeof req.query.keyword === "string" ? req.query.keyword.trim() : "";

    const status =
      typeof req.query.status === "string" ? req.query.status : "ALL";

    let sql = `
      SELECT
        bt.ma_bien_the,
        bt.ma_sp,
        sp.ten_sp,
        bt.ma_mau,
        ms.ten_mau,
        ms.ma_hex,
        bt.ma_size,
        ks.ten_size,
        bt.sku,
        bt.so_luong_ton,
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
      data: rows,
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
    const id = Number(req.params.id);
    const rawQuantity = req.body?.so_luong_ton;

    const validId = Number.isSafeInteger(id) && id > 0;

    const validQuantity =
      (typeof rawQuantity === "number" ||
        (typeof rawQuantity === "string" &&
          rawQuantity.trim() !== "" &&
          /^\d+$/.test(rawQuantity))) &&
      Number.isSafeInteger(Number(rawQuantity)) &&
      Number(rawQuantity) >= 0;

    if (!validId) {
      return res.status(400).json({
        success: false,
        message: "Mã biến thể không hợp lệ.",
      });
    }

    if (!validQuantity) {
      return res.status(400).json({
        success: false,
        message: "Số lượng tồn kho phải là số nguyên không âm.",
      });
    }

    // Kiểm tra biến thể có tồn tại và đang hoạt động
    const [existingRows] = await db.query(
      `SELECT ma_bien_the
       FROM bien_the_san_pham
       WHERE ma_bien_the = ? AND trang_thai = 1
       LIMIT 1`,
      [id]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy biến thể đang hoạt động.",
      });
    }

    await db.query(
      `UPDATE bien_the_san_pham
       SET so_luong_ton = ?
       WHERE ma_bien_the = ? AND trang_thai = 1`,
      [Number(rawQuantity), id]
    );

    res.json({
      success: true,
      message: "Cập nhật tồn kho thành công.",
    });
  } catch (error) {
    next(error);
  }
};

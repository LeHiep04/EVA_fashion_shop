/**
 * [File]: customer.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module customer.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: getCustomerStats, getCustomers, params, getCustomerById
 */

import db from "../config/database.js";

// Thống kê tổng số khách hàng
export const getCustomerStats = async (req, res, next) => {
  try {
    const [rows] = await db.query(`
      SELECT COUNT(*) AS tong_khach_hang
      FROM khach_hang
    `);

    res.json({
      success: true,
      data: {
        tong_khach_hang: rows[0].tong_khach_hang,
      },
    });
  } catch (error) {
    next(error);
  }
};

// Lấy danh sách và tìm kiếm khách hàng
export const getCustomers = async (req, res, next) => {
  try {
    const { keyword = "" } = req.query;

    let sql = `
      SELECT
        kh.ma_kh,
        kh.ho_ten,
        kh.so_dien_thoai,
        kh.gioi_tinh,
        kh.ngay_sinh,
        COUNT(DISTINCT dh.ma_dh) AS tong_don
      FROM khach_hang kh
      LEFT JOIN don_hang dh ON dh.ma_kh = kh.ma_kh
    `;

    const params = [];

    if (keyword) {
      sql += `
        WHERE kh.ho_ten LIKE ?
           OR kh.so_dien_thoai LIKE ?
      `;
      params.push(`%${keyword}%`, `%${keyword}%`);
    }

    sql += `
      GROUP BY
        kh.ma_kh,
        kh.ho_ten,
        kh.so_dien_thoai,
        kh.gioi_tinh,
        kh.ngay_sinh
      ORDER BY kh.ma_kh DESC
    `;

    const [customers] = await db.query(sql, params);

    res.json({
      success: true,
      data: customers,
    });
  } catch (error) {
    next(error);
  }
};

// Xem chi tiết khách hàng
export const getCustomerById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [customers] = await db.query(
      `SELECT * FROM khach_hang WHERE ma_kh = ?`,
      [id]
    );

    if (customers.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy khách hàng",
      });
    }

    const [addresses] = await db.query(
      `
        SELECT *
        FROM dia_chi
        WHERE ma_kh = ?
        ORDER BY mac_dinh DESC, ma_dia_chi DESC
      `,
      [id]
    );

    const [orders] = await db.query(
      `
        SELECT
          ma_dh,
          ngay_dat,
          tam_tinh,
          tien_giam,
          phi_van_chuyen,
          tong_tien,
          trang_thai
        FROM don_hang
        WHERE ma_kh = ?
        ORDER BY ngay_dat DESC
      `,
      [id]
    );

    res.json({
      success: true,
      data: {
        ...customers[0],
        dia_chi: addresses,
        don_hang: orders,
      },
    });
  } catch (error) {
    next(error);
  }
};

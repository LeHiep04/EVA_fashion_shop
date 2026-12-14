/**
 * [File]: address.service.js
 * [Khu vực]: Backend Service Địa chỉ
 * [Mô tả]: CRUD sổ địa chỉ (dia_chi), khóa FOR UPDATE khi đặt mặc định/xóa
 * [Hàm / Thành phần chính]: getCustomerId, error, defaultName, validateAddress, requiredFields, getAddresses, ma_kh, createAddress
 */

import db from "../config/database.js";

const getCustomerId = async (connection, ma_tk) => {
  const [rows] = await connection.query(
    "SELECT ma_kh FROM khach_hang WHERE ma_tk = ? LIMIT 1",
    [ma_tk]
  );

  if (rows.length > 0) {
    return rows[0].ma_kh;
  }

  // Tự động liên kết/tạo hồ sơ khách hàng nếu tài khoản tồn tại
  const [tkRows] = await connection.query(
    "SELECT email FROM tai_khoan WHERE ma_tk = ? LIMIT 1",
    [ma_tk]
  );

  if (!tkRows.length) {
    const error = new Error("Tài khoản không tồn tại.");
    error.status = 404;
    throw error;
  }

  const defaultName = tkRows[0].email.split("@")[0];
  const [insertRes] = await connection.query(
    "INSERT INTO khach_hang (ma_tk, ho_ten) VALUES (?, ?)",
    [ma_tk, defaultName]
  );

  return insertRes.insertId;
};

const validateAddress = (data) => {
  const requiredFields = [
    "nguoi_nhan",
    "so_dien_thoai",
    "dia_chi_chi_tiet",
    "phuong_xa",
    "tinh_thanh",
  ];

  for (const field of requiredFields) {
    if (!String(data[field] ?? "").trim()) {
      const error = new Error("Vui lòng nhập đầy đủ thông tin địa chỉ.");
      error.status = 400;
      throw error;
    }
  }

  if (!/^[0-9+\s().-]{9,15}$/.test(String(data.so_dien_thoai ?? "").trim())) {
    const error = new Error("Số điện thoại không hợp lệ.");
    error.status = 400;
    throw error;
  }
};

export const getAddresses = async (ma_tk) => {
  const ma_kh = await getCustomerId(db, ma_tk);

  const [rows] = await db.query(
    `SELECT ma_dia_chi, nguoi_nhan, so_dien_thoai,
            dia_chi_chi_tiet, phuong_xa, quan_huyen,
            tinh_thanh, mac_dinh
     FROM dia_chi
     WHERE ma_kh = ?
     ORDER BY mac_dinh DESC, ma_dia_chi DESC`,
    [ma_kh]
  );

  return rows;
};

export const createAddress = async (ma_tk, data) => {
  validateAddress(data);

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const ma_kh = await getCustomerId(connection, ma_tk);

    const [existing] = await connection.query(
      "SELECT COUNT(*) AS total FROM dia_chi WHERE ma_kh = ?",
      [ma_kh]
    );

    const isDefault =
      existing[0].total === 0 || Boolean(data.mac_dinh);

    if (isDefault) {
      await connection.query(
        "UPDATE dia_chi SET mac_dinh = 0 WHERE ma_kh = ?",
        [ma_kh]
      );
    }

    const [result] = await connection.query(
      `INSERT INTO dia_chi (
        ma_kh, nguoi_nhan, so_dien_thoai,
        dia_chi_chi_tiet, phuong_xa, quan_huyen,
        tinh_thanh, mac_dinh
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ma_kh,
        data.nguoi_nhan.trim(),
        data.so_dien_thoai.trim(),
        data.dia_chi_chi_tiet.trim(),
        data.phuong_xa.trim(),
        String(data.quan_huyen ?? "").trim(),
        data.tinh_thanh.trim(),
        isDefault ? 1 : 0,
      ]
    );

    await connection.commit();

    return { ma_dia_chi: result.insertId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const updateAddress = async (ma_tk, ma_dia_chi, data) => {
  validateAddress(data);

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const ma_kh = await getCustomerId(connection, ma_tk);

    const [rows] = await connection.query(
      "SELECT ma_dia_chi, mac_dinh FROM dia_chi WHERE ma_dia_chi = ? AND ma_kh = ? FOR UPDATE",
      [ma_dia_chi, ma_kh]
    );

    if (!rows.length) {
      throw new Error("Không tìm thấy địa chỉ.");
    }

    const isDefault =
      data.mac_dinh === undefined
        ? Boolean(rows[0].mac_dinh)
        : Boolean(data.mac_dinh);

    if (isDefault) {
      await connection.query(
        "UPDATE dia_chi SET mac_dinh = 0 WHERE ma_kh = ?",
        [ma_kh]
      );
    }

    await connection.query(
      `UPDATE dia_chi
       SET nguoi_nhan = ?, so_dien_thoai = ?,
           dia_chi_chi_tiet = ?, phuong_xa = ?,
           quan_huyen = ?, tinh_thanh = ?, mac_dinh = ?
       WHERE ma_dia_chi = ? AND ma_kh = ?`,
      [
        data.nguoi_nhan.trim(),
        data.so_dien_thoai.trim(),
        data.dia_chi_chi_tiet.trim(),
        data.phuong_xa.trim(),
        String(data.quan_huyen ?? "").trim(),
        data.tinh_thanh.trim(),
        isDefault ? 1 : 0,
        ma_dia_chi,
        ma_kh,
      ]
    );

    await connection.commit();

    return { ma_dia_chi: Number(ma_dia_chi) };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const deleteAddress = async (ma_tk, ma_dia_chi) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const ma_kh = await getCustomerId(connection, ma_tk);

    const [rows] = await connection.query(
      "SELECT ma_dia_chi, mac_dinh FROM dia_chi WHERE ma_dia_chi = ? AND ma_kh = ? FOR UPDATE",
      [ma_dia_chi, ma_kh]
    );

    if (!rows.length) {
      throw new Error("Không tìm thấy địa chỉ.");
    }

    await connection.query(
      "DELETE FROM dia_chi WHERE ma_dia_chi = ? AND ma_kh = ?",
      [ma_dia_chi, ma_kh]
    );

    if (rows[0].mac_dinh) {
      const [remaining] = await connection.query(
        `SELECT ma_dia_chi FROM dia_chi
         WHERE ma_kh = ?
         ORDER BY ma_dia_chi DESC LIMIT 1`,
        [ma_kh]
      );

      if (remaining.length) {
        await connection.query(
          "UPDATE dia_chi SET mac_dinh = 1 WHERE ma_dia_chi = ?",
          [remaining[0].ma_dia_chi]
        );
      }
    }

    await connection.commit();

    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const setDefaultAddress = async (ma_tk, ma_dia_chi) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const ma_kh = await getCustomerId(connection, ma_tk);

    const [rows] = await connection.query(
      "SELECT ma_dia_chi FROM dia_chi WHERE ma_dia_chi = ? AND ma_kh = ? FOR UPDATE",
      [ma_dia_chi, ma_kh]
    );

    if (!rows.length) {
      throw new Error("Không tìm thấy địa chỉ.");
    }

    await connection.query(
      "UPDATE dia_chi SET mac_dinh = 0 WHERE ma_kh = ?",
      [ma_kh]
    );

    await connection.query(
      "UPDATE dia_chi SET mac_dinh = 1 WHERE ma_dia_chi = ? AND ma_kh = ?",
      [ma_dia_chi, ma_kh]
    );

    await connection.commit();

    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

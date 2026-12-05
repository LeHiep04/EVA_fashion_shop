import db from "../config/database.js";

const ensureUserExists = async (connection, ma_nd) => {
  const [rows] = await connection.query(
    "SELECT ma_nd FROM nguoi_dung WHERE ma_nd = ? LIMIT 1",
    [ma_nd]
  );

  if (!rows.length) {
    const error = new Error("Tài khoản không tồn tại.");
    error.status = 404;
    throw error;
  }

  return rows[0].ma_nd;
};

const validateAddress = (data) => {
  const requiredFields = [
    "nguoi_nhan",
    "so_dien_thoai",
    "dia_chi_chi_tiet",
    "phuong_xa",
    "quan_huyen",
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

export const getAddresses = async (ma_nd) => {
  await ensureUserExists(db, ma_nd);

  const [rows] = await db.query(
    `SELECT ma_dia_chi, nguoi_nhan, so_dien_thoai,
            dia_chi_chi_tiet, phuong_xa, quan_huyen,
            tinh_thanh, mac_dinh
     FROM dia_chi
     WHERE ma_nd = ?
     ORDER BY mac_dinh DESC, ma_dia_chi DESC`,
    [ma_nd]
  );

  return rows;
};

export const createAddress = async (ma_nd, data) => {
  validateAddress(data);

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    await ensureUserExists(connection, ma_nd);

    const [existing] = await connection.query(
      "SELECT COUNT(*) AS total FROM dia_chi WHERE ma_nd = ?",
      [ma_nd]
    );

    const isDefault =
      existing[0].total === 0 || Boolean(data.mac_dinh);

    if (isDefault) {
      await connection.query(
        "UPDATE dia_chi SET mac_dinh = 0 WHERE ma_nd = ?",
        [ma_nd]
      );
    }

    const [result] = await connection.query(
      `INSERT INTO dia_chi (
        ma_nd, nguoi_nhan, so_dien_thoai,
        dia_chi_chi_tiet, phuong_xa, quan_huyen,
        tinh_thanh, mac_dinh
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ma_nd,
        data.nguoi_nhan.trim(),
        data.so_dien_thoai.trim(),
        data.dia_chi_chi_tiet.trim(),
        data.phuong_xa.trim(),
        data.quan_huyen.trim(),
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

export const updateAddress = async (ma_nd, ma_dia_chi, data) => {
  validateAddress(data);

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    await ensureUserExists(connection, ma_nd);

    const [rows] = await connection.query(
      "SELECT ma_dia_chi, mac_dinh FROM dia_chi WHERE ma_dia_chi = ? AND ma_nd = ? FOR UPDATE",
      [ma_dia_chi, ma_nd]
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
        "UPDATE dia_chi SET mac_dinh = 0 WHERE ma_nd = ?",
        [ma_nd]
      );
    }

    await connection.query(
      `UPDATE dia_chi
       SET nguoi_nhan = ?, so_dien_thoai = ?,
           dia_chi_chi_tiet = ?, phuong_xa = ?,
           quan_huyen = ?, tinh_thanh = ?, mac_dinh = ?
       WHERE ma_dia_chi = ? AND ma_nd = ?`,
      [
        data.nguoi_nhan.trim(),
        data.so_dien_thoai.trim(),
        data.dia_chi_chi_tiet.trim(),
        data.phuong_xa.trim(),
        data.quan_huyen.trim(),
        data.tinh_thanh.trim(),
        isDefault ? 1 : 0,
        ma_dia_chi,
        ma_nd,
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

export const deleteAddress = async (ma_nd, ma_dia_chi) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    await ensureUserExists(connection, ma_nd);

    const [rows] = await connection.query(
      "SELECT ma_dia_chi, mac_dinh FROM dia_chi WHERE ma_dia_chi = ? AND ma_nd = ? FOR UPDATE",
      [ma_dia_chi, ma_nd]
    );

    if (!rows.length) {
      throw new Error("Không tìm thấy địa chỉ.");
    }

    await connection.query(
      "DELETE FROM dia_chi WHERE ma_dia_chi = ? AND ma_nd = ?",
      [ma_dia_chi, ma_nd]
    );

    if (rows[0].mac_dinh) {
      const [remaining] = await connection.query(
        `SELECT ma_dia_chi FROM dia_chi
         WHERE ma_nd = ?
         ORDER BY ma_dia_chi DESC LIMIT 1`,
        [ma_nd]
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

export const setDefaultAddress = async (ma_nd, ma_dia_chi) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    await ensureUserExists(connection, ma_nd);

    const [rows] = await connection.query(
      "SELECT ma_dia_chi FROM dia_chi WHERE ma_dia_chi = ? AND ma_nd = ? FOR UPDATE",
      [ma_dia_chi, ma_nd]
    );

    if (!rows.length) {
      throw new Error("Không tìm thấy địa chỉ.");
    }

    await connection.query(
      "UPDATE dia_chi SET mac_dinh = 0 WHERE ma_nd = ?",
      [ma_nd]
    );

    await connection.query(
      "UPDATE dia_chi SET mac_dinh = 1 WHERE ma_dia_chi = ? AND ma_nd = ?",
      [ma_dia_chi, ma_nd]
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

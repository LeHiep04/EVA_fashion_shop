/**
 * [File]: auth.service.js
 * [Khu vực]: Backend Service Auth
 * [Mô tả]: Nghiệp vụ đăng ký, đăng nhập bcrypt, ký JWT, cập nhật hồ sơ và đổi mật khẩu
 * [Hàm / Thành phần chính]: SALT_ROUNDS, ensurePasswordFlagColumn, register, connection, normalizedEmail, error, hashedPassword, ma_tk
 */

import db from "../config/database.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const SALT_ROUNDS = 10;

let passwordFlagSchemaReady = false;
async function ensurePasswordFlagColumn() {
  if (passwordFlagSchemaReady) return;
  try {
    const [cols] = await db.query(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'tai_khoan'
         AND COLUMN_NAME = 'da_dat_mat_khau'`
    );
    if (cols.length === 0) {
      await db.query(
        `ALTER TABLE tai_khoan
         ADD COLUMN da_dat_mat_khau TINYINT(1) NULL DEFAULT NULL`
      );
    }
    passwordFlagSchemaReady = true;
  } catch (err) {
    console.warn("Không thể tự động kiểm tra cột da_dat_mat_khau:", err.message);
  }
}

export const register = async ({
  ho_ten,
  email,
  mat_khau,
  so_dien_thoai,
}) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const normalizedEmail = email.trim().toLowerCase();

    const [existingAccounts] = await connection.query(
      `SELECT ma_tk FROM tai_khoan WHERE email = ?`,
      [normalizedEmail]
    );

    if (existingAccounts.length) {
      const error = new Error("Email đã được sử dụng.");
      error.status = 409;
      throw error;
    }

    if (so_dien_thoai) {
      const [existingPhones] = await connection.query(
        `SELECT ma_kh FROM khach_hang WHERE so_dien_thoai = ?`,
        [so_dien_thoai]
      );

      if (existingPhones.length) {
        const error = new Error("Số điện thoại đã được sử dụng.");
        error.status = 409;
        throw error;
      }
    }

    const hashedPassword = await bcrypt.hash(
      mat_khau,
      SALT_ROUNDS
    );

    const [accountResult] = await connection.query(
      `INSERT INTO tai_khoan
       (email, mat_khau, vai_tro, trang_thai)
       VALUES (?, ?, 'CUSTOMER', 'ACTIVE')`,
      [normalizedEmail, hashedPassword]
    );

    const ma_tk = accountResult.insertId;

    await connection.query(
      `INSERT INTO khach_hang
       (ma_tk, ho_ten, so_dien_thoai)
       VALUES (?, ?, ?)`,
      [ma_tk, ho_ten.trim(), so_dien_thoai || null]
    );

    await connection.commit();

    return {
      ma_tk,
      email: normalizedEmail,
      ho_ten: ho_ten.trim(),
      vai_tro: "CUSTOMER",
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export const login = async ({ email, mat_khau }) => {
  const normalizedEmail = email.trim().toLowerCase();

  const [rows] = await db.query(
    `SELECT
        tk.ma_tk,
        tk.email,
        tk.mat_khau,
        tk.vai_tro,
        tk.trang_thai,
        kh.ma_kh,
        kh.ho_ten,
        kh.so_dien_thoai,
        kh.anh_dai_dien
     FROM tai_khoan tk
     LEFT JOIN khach_hang kh ON tk.ma_tk = kh.ma_tk
     WHERE tk.email = ?
     LIMIT 1`,
    [normalizedEmail]
  );

  if (!rows.length) {
    const error = new Error("Email hoặc mật khẩu không chính xác.");
    error.status = 401;
    throw error;
  }

  const account = rows[0];

  const isPasswordValid = await bcrypt.compare(
    mat_khau,
    account.mat_khau
  );

  if (!isPasswordValid) {
    const error = new Error("Email hoặc mật khẩu không chính xác.");
    error.status = 401;
    throw error;
  }

  if (account.trang_thai !== "ACTIVE") {
    const error = new Error("Tài khoản đã bị khóa.");
    error.status = 403;
    throw error;
  }

  const token = jwt.sign(
    {
      ma_tk: account.ma_tk,
      vai_tro: account.vai_tro,
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || "7d",
    }
  );

  return {
    token,
    user: {
      ma_tk: account.ma_tk,
      ma_kh: account.ma_kh,
      email: account.email,
      ho_ten: account.ho_ten,
      so_dien_thoai: account.so_dien_thoai,
      vai_tro: account.vai_tro,
      anh_dai_dien: account.anh_dai_dien || null,
    },
  };
};

export const getCurrentUser = async (ma_tk) => {
  await ensurePasswordFlagColumn();

  const [rows] = await db.query(
    `SELECT
        tk.ma_tk,
        tk.email,
        tk.vai_tro,
        tk.trang_thai,
        tk.da_dat_mat_khau,
        EXISTS(
          SELECT 1
          FROM tai_khoan_mang_xa_hoi mxh
          WHERE mxh.ma_tk = tk.ma_tk
        ) AS is_google_account,
        kh.ma_kh,
        kh.ho_ten,
        kh.so_dien_thoai,
        kh.gioi_tinh,
        kh.ngay_sinh,
        kh.chieu_cao,
        kh.can_nang,
        kh.dang_nguoi,
        kh.gu_thoi_trang,
        kh.anh_dai_dien
     FROM tai_khoan tk
     LEFT JOIN khach_hang kh ON tk.ma_tk = kh.ma_tk
     WHERE tk.ma_tk = ?
     LIMIT 1`,
    [ma_tk]
  );

  if (!rows.length || rows[0].trang_thai !== "ACTIVE") {
    const error = new Error("Tài khoản không tồn tại hoặc đã bị khóa.");
    error.status = 401;
    throw error;
  }

  const row = rows[0];
  const isGoogle = Boolean(row.is_google_account);
  const hasPassword =
    row.da_dat_mat_khau !== null && row.da_dat_mat_khau !== undefined
      ? Boolean(row.da_dat_mat_khau)
      : !isGoogle;

  return {
    ...row,
    is_google_account: isGoogle,
    has_password: hasPassword,
  };
};

export const changePassword = async (
  ma_tk,
  { mat_khau_cu, mat_khau_moi }
) => {
  await ensurePasswordFlagColumn();

  const [rows] = await db.query(
    `SELECT
        tk.ma_tk,
        tk.mat_khau,
        tk.trang_thai,
        tk.da_dat_mat_khau,
        EXISTS(
          SELECT 1
          FROM tai_khoan_mang_xa_hoi mxh
          WHERE mxh.ma_tk = tk.ma_tk
        ) AS is_google_account
     FROM tai_khoan tk
     WHERE tk.ma_tk = ?
     LIMIT 1`,
    [ma_tk]
  );

  if (!rows.length || rows[0].trang_thai !== "ACTIVE") {
    const error = new Error("Tài khoản không tồn tại hoặc đã bị khóa.");
    error.status = 401;
    throw error;
  }

  const account = rows[0];
  const isGoogle = Boolean(account.is_google_account);
  const requiresCurrentPassword =
    account.da_dat_mat_khau !== null && account.da_dat_mat_khau !== undefined
      ? Boolean(account.da_dat_mat_khau)
      : !isGoogle;

  if (requiresCurrentPassword) {
    if (!mat_khau_cu) {
      const error = new Error("Vui lòng nhập mật khẩu hiện tại.");
      error.status = 400;
      throw error;
    }

    const isMatch = await bcrypt.compare(mat_khau_cu, account.mat_khau);
    if (!isMatch) {
      const error = new Error("Mật khẩu hiện tại không chính xác.");
      error.status = 400;
      throw error;
    }

    const isSameAsOld = await bcrypt.compare(mat_khau_moi, account.mat_khau);
    if (isSameAsOld) {
      const error = new Error("Mật khẩu mới phải khác mật khẩu hiện tại.");
      error.status = 400;
      throw error;
    }
  }

  const hashedNewPassword = await bcrypt.hash(mat_khau_moi, SALT_ROUNDS);

  await db.query(
    `UPDATE tai_khoan
     SET mat_khau = ?, da_dat_mat_khau = 1
     WHERE ma_tk = ?`,
    [hashedNewPassword, ma_tk]
  );

  return getCurrentUser(ma_tk);
};

export const updateProfile = async (ma_tk, { ho_ten, so_dien_thoai, gioi_tinh, ngay_sinh }) => {
  const [rows] = await db.query(
    "SELECT ma_kh FROM khach_hang WHERE ma_tk = ? LIMIT 1",
    [ma_tk]
  );

  if (!rows.length) {
    await db.query(
      "INSERT INTO khach_hang (ma_tk, ho_ten, so_dien_thoai, gioi_tinh, ngay_sinh) VALUES (?, ?, ?, ?, ?)",
      [ma_tk, ho_ten || null, so_dien_thoai || null, gioi_tinh || "KHAC", ngay_sinh || null]
    );
  } else {
    await db.query(
      `UPDATE khach_hang
       SET ho_ten = ?, so_dien_thoai = ?, gioi_tinh = ?, ngay_sinh = ?
       WHERE ma_tk = ?`,
      [ho_ten || null, so_dien_thoai || null, gioi_tinh || "KHAC", ngay_sinh || null, ma_tk]
    );
  }

  return getCurrentUser(ma_tk);
};

export const updateAvatar = async (ma_tk, avatarUrl) => {
  const [rows] = await db.query(
    "SELECT ma_kh FROM khach_hang WHERE ma_tk = ? LIMIT 1",
    [ma_tk]
  );

  if (!rows.length) {
    await db.query(
      "INSERT INTO khach_hang (ma_tk, anh_dai_dien) VALUES (?, ?)",
      [ma_tk, avatarUrl]
    );
  } else {
    await db.query(
      "UPDATE khach_hang SET anh_dai_dien = ? WHERE ma_tk = ?",
      [avatarUrl, ma_tk]
    );
  }

  return getCurrentUser(ma_tk);
};

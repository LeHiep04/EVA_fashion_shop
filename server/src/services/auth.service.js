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
         AND TABLE_NAME = 'nguoi_dung'
         AND COLUMN_NAME = 'da_dat_mat_khau'`
    );
    if (cols.length === 0) {
      await db.query(
        `ALTER TABLE nguoi_dung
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
      `SELECT ma_nd FROM nguoi_dung WHERE email = ?`,
      [normalizedEmail]
    );

    if (existingAccounts.length) {
      const error = new Error("Email đã được sử dụng.");
      error.status = 409;
      throw error;
    }

    if (so_dien_thoai) {
      const [existingPhones] = await connection.query(
        `SELECT ma_nd FROM nguoi_dung WHERE so_dien_thoai = ?`,
        [so_dien_thoai]
      );

      if (existingPhones.length) {
        const error = new Error("Số điện thoại đã được sử dụng.");
        error.status = 409;
        throw error;
      }
    }

    const hashedPassword = await bcrypt.hash(mat_khau, SALT_ROUNDS);

    const [accountResult] = await connection.query(
      `INSERT INTO nguoi_dung
       (email, mat_khau, vai_tro, trang_thai, da_dat_mat_khau, ho_ten, so_dien_thoai)
       VALUES (?, ?, 'CUSTOMER', 'ACTIVE', 1, ?, ?)`,
      [normalizedEmail, hashedPassword, ho_ten.trim(), so_dien_thoai || null]
    );

    const ma_nd = accountResult.insertId;

    await connection.commit();

    return {
      ma_nd,
      ma_tk: ma_nd,
      ma_kh: ma_nd,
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
        ma_nd,
        email,
        mat_khau,
        vai_tro,
        trang_thai,
        ho_ten,
        so_dien_thoai,
        anh_dai_dien
     FROM nguoi_dung
     WHERE email = ?
     LIMIT 1`,
    [normalizedEmail]
  );

  if (!rows.length) {
    const error = new Error("Email hoặc mật khẩu không chính xác.");
    error.status = 401;
    throw error;
  }

  const account = rows[0];

  const isPasswordValid = await bcrypt.compare(mat_khau, account.mat_khau);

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
      ma_nd: account.ma_nd,
      ma_tk: account.ma_nd,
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
      ma_nd: account.ma_nd,
      ma_tk: account.ma_nd,
      ma_kh: account.ma_nd,
      email: account.email,
      ho_ten: account.ho_ten,
      so_dien_thoai: account.so_dien_thoai,
      vai_tro: account.vai_tro,
      anh_dai_dien: account.anh_dai_dien || null,
    },
  };
};

export const getCurrentUser = async (ma_nd) => {
  await ensurePasswordFlagColumn();

  const [rows] = await db.query(
    `SELECT
        ma_nd,
        ma_nd AS ma_tk,
        ma_nd AS ma_kh,
        email,
        google_id,
        vai_tro,
        trang_thai,
        da_dat_mat_khau,
        ho_ten,
        so_dien_thoai,
        gioi_tinh,
        ngay_sinh,
        chieu_cao,
        can_nang,
        dang_nguoi,
        gu_thoi_trang,
        anh_dai_dien
     FROM nguoi_dung
     WHERE ma_nd = ?
     LIMIT 1`,
    [ma_nd]
  );

  if (!rows.length || rows[0].trang_thai !== "ACTIVE") {
    const error = new Error("Tài khoản không tồn tại hoặc đã bị khóa.");
    error.status = 401;
    throw error;
  }

  const row = rows[0];
  const isGoogle = Boolean(row.google_id);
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
  ma_nd,
  { mat_khau_cu, mat_khau_moi }
) => {
  await ensurePasswordFlagColumn();

  const [rows] = await db.query(
    `SELECT
        ma_nd,
        mat_khau,
        google_id,
        trang_thai,
        da_dat_mat_khau
     FROM nguoi_dung
     WHERE ma_nd = ?
     LIMIT 1`,
    [ma_nd]
  );

  if (!rows.length || rows[0].trang_thai !== "ACTIVE") {
    const error = new Error("Tài khoản không tồn tại hoặc đã bị khóa.");
    error.status = 401;
    throw error;
  }

  const account = rows[0];
  const isGoogle = Boolean(account.google_id);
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
    `UPDATE nguoi_dung
     SET mat_khau = ?, da_dat_mat_khau = 1
     WHERE ma_nd = ?`,
    [hashedNewPassword, ma_nd]
  );

  return getCurrentUser(ma_nd);
};

export const updateProfile = async (
  ma_nd,
  { ho_ten, so_dien_thoai, gioi_tinh, ngay_sinh }
) => {
  await db.query(
    `UPDATE nguoi_dung
     SET ho_ten = ?, so_dien_thoai = ?, gioi_tinh = ?, ngay_sinh = ?
     WHERE ma_nd = ?`,
    [ho_ten || null, so_dien_thoai || null, gioi_tinh || "KHAC", ngay_sinh || null, ma_nd]
  );

  return getCurrentUser(ma_nd);
};

export const updateAvatar = async (ma_nd, avatarUrl) => {
  await db.query(
    "UPDATE nguoi_dung SET anh_dai_dien = ? WHERE ma_nd = ?",
    [avatarUrl, ma_nd]
  );

  return getCurrentUser(ma_nd);
};

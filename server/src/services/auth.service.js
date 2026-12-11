
import db from "../config/database.js";
import bcrypt from "bcrypt";
import { accountHasPassword, accountIdSql, bcryptHash, issueAuthToken, localPasswordPrefix } from "./auth-session.js";
import { serializeOrderId } from "../utils/order-id.js";

export const SALT_ROUNDS = 10;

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
      [normalizedEmail, localPasswordPrefix + hashedPassword]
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

  const [rows] = await db.execute(
    `SELECT
        CAST(tk.ma_tk AS CHAR) ma_tk,
        tk.email,
        tk.mat_khau,
        tk.vai_tro,
        tk.trang_thai,
        kh.ma_kh,
        kh.ho_ten,
        kh.so_dien_thoai,
        EXISTS(SELECT 1 FROM tai_khoan_mang_xa_hoi s WHERE s.ma_tk = tk.ma_tk AND s.nha_cung_cap = 'GOOGLE') is_google_account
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

  const isPasswordValid = accountHasPassword(account) && await bcrypt.compare(mat_khau, bcryptHash(account.mat_khau));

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

  const token = issueAuthToken({ ...account, ma_tk: serializeOrderId(account.ma_tk) });

  return {
    token,
    user: await getCurrentUser(account.ma_tk),
  };
};

export const getCurrentUser = async (ma_tk, connection = db) => {
  const [rows] = await connection.execute(
    `SELECT
        CAST(tk.ma_tk AS CHAR) ma_tk,
        tk.email,
        tk.vai_tro,
        tk.trang_thai,
        CAST(kh.ma_kh AS CHAR) ma_kh,
        kh.ho_ten,
        kh.so_dien_thoai,
        kh.gioi_tinh,
        DATE_FORMAT(kh.ngay_sinh, '%Y-%m-%d') ngay_sinh,
        kh.chieu_cao,
        kh.can_nang,
        kh.dang_nguoi,
        kh.gu_thoi_trang,
        tk.mat_khau,
        EXISTS(SELECT 1 FROM tai_khoan_mang_xa_hoi s WHERE s.ma_tk = tk.ma_tk AND s.nha_cung_cap = 'GOOGLE') is_google_account
     FROM tai_khoan tk
     LEFT JOIN khach_hang kh ON tk.ma_tk = kh.ma_tk
     WHERE tk.ma_tk = ${accountIdSql}
     LIMIT 1`,
    [ma_tk]
  );

  if (!rows.length || rows[0].trang_thai !== "ACTIVE") {
    const error = new Error("Tài khoản không tồn tại hoặc đã bị khóa.");
    error.status = 401;
    throw error;
  }

  const { mat_khau, is_google_account, ...user } = rows[0];
  return { ...user, ma_tk: serializeOrderId(user.ma_tk), ma_kh: user.ma_kh === null ? null : serializeOrderId(user.ma_kh),
    is_google_account: Boolean(is_google_account), has_password: accountHasPassword({ mat_khau, is_google_account, vai_tro: user.vai_tro }) };
};

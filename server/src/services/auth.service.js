
import db from "../config/database.js";
import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import { accountHasPassword, accountIdSql, bcryptHash, canComparePassword, localPasswordPrefix } from "./auth-session.js";
import { issueCustomerSession, lockSessionAccount, sessionTransaction, SessionError } from "./customer-session.js";
import { serializeOrderId } from "../utils/order-id.js";
import { normalizeAuthEmail } from "../utils/auth-input.js";
import { startAdminLogin } from "./admin-mfa.service.js";

export const SALT_ROUNDS = 10;
const dummyPasswordHash = bcrypt.hashSync(randomBytes(32), SALT_ROUNDS);

export const register = async ({
  ho_ten,
  email,
  mat_khau,
  so_dien_thoai,
}) => {
  // Spend the same bcrypt work whether or not the email or phone already exists.
  const hashedPassword = await bcrypt.hash(mat_khau, SALT_ROUNDS);
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const normalizedEmail = normalizeAuthEmail(email);

    const [existingAccounts] = await connection.query(
      `SELECT ma_tk FROM tai_khoan WHERE email = ?`,
      [normalizedEmail]
    );

    let phoneExists = false;
    if (so_dien_thoai) {
      const [existingPhones] = await connection.query(
        `SELECT ma_kh FROM khach_hang WHERE so_dien_thoai = ?`,
        [so_dien_thoai]
      );
      phoneExists = existingPhones.length > 0;
    }
    if (existingAccounts.length || phoneExists) {
      await connection.rollback();
      return;
    }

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

  } catch (error) {
    await connection.rollback();
    if (error.code !== "ER_DUP_ENTRY") throw error;
  } finally {
    connection.release();
  }
};

export const login = async ({ email, mat_khau }) => {
  const normalizedEmail = normalizeAuthEmail(email);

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

  const account = rows[0];
  const hash = account && accountHasPassword(account) && canComparePassword(mat_khau, account.mat_khau)
    ? bcryptHash(account.mat_khau) : null;
  const validPassword = await bcrypt.compare(mat_khau, hash ?? dummyPasswordHash);
  if (!hash || !validPassword || account.trang_thai !== "ACTIVE") {
    const error = new Error("Email hoặc mật khẩu không chính xác.");
    error.status = 401;
    throw error;
  }

  if (account.vai_tro === "ADMIN") return startAdminLogin(account);

  return sessionTransaction(async connection => {
    const current = await lockSessionAccount(connection,account.ma_tk);
    if (current?.mat_khau !== account.mat_khau) throw new SessionError(401,"SESSION_INVALID");
    const session = await issueCustomerSession(connection,current);
    return { ...session, user: await getCurrentUser(account.ma_tk,connection) };
  });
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

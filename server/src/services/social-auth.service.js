/**
 * [File]: social-auth.service.js
 * [Khu vực]: Backend Service Auth
 * [Mô tả]: Xác thực Google ID Token và liên kết/tạo tài khoản trong tai_khoan_mang_xa_hoi
 * [Hàm / Thành phần chính]: googleClient, loginWithGoogle, error, ticket, googleId, email, hoTen, connection
 */
import db from "../config/database.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { OAuth2Client } from "google-auth-library";

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID
);

export async function loginWithGoogle(credential) {
  if (!process.env.GOOGLE_CLIENT_ID) {
    const error = new Error("Google Login chưa được cấu hình.");
    error.status = 503;
    throw error;
  }

  if (typeof credential !== "string" || !credential.trim()) {
    const error = new Error("Thiếu thông tin xác thực Google.");
    error.status = 400;
    throw error;
  }

  let payload;

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    payload = ticket.getPayload();
  } catch {
    const error = new Error("Token Google không hợp lệ hoặc đã hết hạn.");
    error.status = 401;
    throw error;
  }

  if (!payload?.sub || !payload?.email || !payload.email_verified) {
    const error = new Error("Tài khoản Google chưa xác minh email.");
    error.status = 401;
    throw error;
  }

  const googleId = payload.sub;
  const email = payload.email.trim().toLowerCase();
  const hoTen = (payload.name || email.split("@")[0]).trim();

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [linkedAccounts] = await connection.query(
      `SELECT tk.ma_tk, tk.trang_thai
       FROM tai_khoan_mang_xa_hoi mxh
       JOIN tai_khoan tk ON tk.ma_tk = mxh.ma_tk
       WHERE mxh.nha_cung_cap = 'GOOGLE'
         AND mxh.provider_user_id = ?
       LIMIT 1`,
      [googleId]
    );

    let maTk;

    if (linkedAccounts.length > 0) {
      const account = linkedAccounts[0];

      if (account.trang_thai !== "ACTIVE") {
        const error = new Error("Tài khoản đã bị khóa.");
        error.status = 403;
        throw error;
      }

      maTk = account.ma_tk;
    } else {
      const [existingAccounts] = await connection.query(
        `SELECT ma_tk
         FROM tai_khoan
         WHERE email = ?
         LIMIT 1`,
        [email]
      );

      if (existingAccounts.length > 0) {
        const error = new Error(
          "Email đã có tài khoản EVA. Hãy đăng nhập bằng mật khẩu để liên kết Google sau."
        );
        error.status = 409;
        throw error;
      }
      const randomPassword = randomBytes(48).toString("hex");
      const hashedPassword = await bcrypt.hash(randomPassword, 10);

      const [accountResult] = await connection.query(
        `INSERT INTO tai_khoan
           (email, mat_khau, vai_tro, trang_thai)
         VALUES (?, ?, 'CUSTOMER', 'ACTIVE')`,
        [email, hashedPassword]
      );

      maTk = accountResult.insertId;

      await connection.query(
        `INSERT INTO khach_hang
           (ma_tk, ho_ten, so_dien_thoai)
         VALUES (?, ?, NULL)`,
        [maTk, hoTen]
      );

      await connection.query(
        `INSERT INTO tai_khoan_mang_xa_hoi
           (ma_tk, nha_cung_cap, provider_user_id)
         VALUES (?, 'GOOGLE', ?)`,
        [maTk, googleId]
      );
    }

    const [users] = await connection.query(
      `SELECT
         tk.ma_tk,
         tk.email,
         tk.vai_tro,
         kh.ma_kh,
         kh.ho_ten,
         kh.so_dien_thoai,
         kh.anh_dai_dien
       FROM tai_khoan tk
       LEFT JOIN khach_hang kh ON kh.ma_tk = tk.ma_tk
       WHERE tk.ma_tk = ?
       LIMIT 1`,
      [maTk]
    );

    if (!users.length) {
      throw new Error("Không tìm thấy thông tin tài khoản.");
    }

    await connection.commit();

    const user = users[0];

    const token = jwt.sign(
      {
        ma_tk: user.ma_tk,
        vai_tro: user.vai_tro,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: process.env.JWT_EXPIRES_IN || "7d",
      }
    );

    return { token, user };
  } catch (error) {
    await connection.rollback();

    if (error.code === "ER_DUP_ENTRY") {
      const conflict = new Error(
        "Tài khoản đã tồn tại hoặc đang được tạo. Vui lòng thử lại."
      );
      conflict.status = 409;
      throw conflict;
    }

    throw error;
  } finally {
    connection.release();
  }
}
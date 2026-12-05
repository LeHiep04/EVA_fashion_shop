import db from "../config/database.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { OAuth2Client } from "google-auth-library";

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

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
      `SELECT ma_nd, trang_thai
       FROM nguoi_dung
       WHERE google_id = ?
       LIMIT 1`,
      [googleId]
    );

    let maNd;

    if (linkedAccounts.length > 0) {
      const account = linkedAccounts[0];

      if (account.trang_thai !== "ACTIVE") {
        const error = new Error("Tài khoản đã bị khóa.");
        error.status = 403;
        throw error;
      }

      maNd = account.ma_nd;
    } else {
      const [existingAccounts] = await connection.query(
        `SELECT ma_nd
         FROM nguoi_dung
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
        `INSERT INTO nguoi_dung
           (email, mat_khau, google_id, vai_tro, trang_thai, da_dat_mat_khau, ho_ten, so_dien_thoai)
         VALUES (?, ?, ?, 'CUSTOMER', 'ACTIVE', 0, ?, NULL)`,
        [email, hashedPassword, googleId, hoTen]
      );

      maNd = accountResult.insertId;
    }

    const [users] = await connection.query(
      `SELECT
         ma_nd,
         ma_nd AS ma_tk,
         ma_nd AS ma_kh,
         email,
         vai_tro,
         ho_ten,
         so_dien_thoai,
         anh_dai_dien
       FROM nguoi_dung
       WHERE ma_nd = ?
       LIMIT 1`,
      [maNd]
    );

    if (!users.length) {
      throw new Error("Không tìm thấy thông tin tài khoản.");
    }

    await connection.commit();

    const user = users[0];

    const token = jwt.sign(
      {
        ma_nd: user.ma_nd,
        ma_tk: user.ma_nd,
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

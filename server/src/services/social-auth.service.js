import { OAuth2Client } from "google-auth-library";
import db from "../config/database.js";
import { getCurrentUser } from "./auth.service.js";
import { accountIdSql, googleOnlyPassword } from "./auth-session.js";
import { issueCustomerSession, lockSessionAccount } from "./customer-session.js";
import { AccountError } from "./profile.service.js";

const google = new OAuth2Client();
export const googleEnabled = () => process.env.GOOGLE_LOGIN_ENABLED === "true" &&
  /^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(process.env.GOOGLE_CLIENT_ID ?? "");

export async function readGoogleIdentity(credential) {
  if (!googleEnabled()) throw new AccountError(503, "Đăng nhập Google chưa được bật.");
  if (typeof credential !== "string" || credential.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(credential)) {
    throw new AccountError(400, "Thông tin xác thực Google không hợp lệ.");
  }
  const audience = process.env.GOOGLE_CLIENT_ID;
  const ticket = await google.verifyIdToken({ idToken: credential, audience }).catch(() => null);
  const payload = ticket?.getPayload();
  if (!payload || !/^[0-9]{1,255}$/.test(payload.sub ?? "") || payload.aud !== audience ||
      (payload.azp !== undefined && payload.azp !== audience) ||
      !["accounts.google.com", "https://accounts.google.com"].includes(payload.iss) ||
      !Number.isSafeInteger(payload.exp) || payload.exp <= Date.now() / 1000 || payload.email_verified !== true) {
    throw new AccountError(401, "Token Google không hợp lệ hoặc đã hết hạn.");
  }
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AccountError(401, "Email Google không hợp lệ.");
  return { ...payload, email };
}

export async function loginWithGoogle(payload) {
  const { email } = payload;
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[linked]] = await connection.execute(`SELECT CAST(t.ma_tk AS CHAR) id, t.mat_khau, t.vai_tro, t.trang_thai
      FROM tai_khoan_mang_xa_hoi s JOIN tai_khoan t ON t.ma_tk=s.ma_tk
      WHERE s.nha_cung_cap='GOOGLE' AND s.provider_user_id=? FOR UPDATE`, [payload.sub]);
    let account = linked;
    if (account && (account.vai_tro !== "CUSTOMER" || account.trang_thai !== "ACTIVE")) {
      throw new AccountError(403, "Tài khoản EVA không thể đăng nhập bằng Google.");
    }
    if (!account) {
      if (!email.endsWith("@gmail.com") && !(typeof payload.hd === "string" && payload.hd)) {
        throw new AccountError(403, "Hãy dùng Gmail hoặc tài khoản Google Workspace để đăng ký.");
      }
      const [[existing]] = await connection.execute("SELECT ma_tk FROM tai_khoan WHERE email=?", [email]);
      if (existing) throw new AccountError(409, "Email đã có tài khoản EVA. Vui lòng dùng phương thức đăng nhập hiện tại.");
      await connection.execute("INSERT INTO tai_khoan (email,mat_khau,vai_tro,trang_thai) VALUES (?,?,'CUSTOMER','ACTIVE')", [email, googleOnlyPassword]);
      const [[{ id }]] = await connection.query("SELECT CAST(LAST_INSERT_ID() AS CHAR) id");
      const display = typeof payload.name === "string" ? payload.name.replace(/[\u0000-\u001f\u007f]/gu, "").trim() : "";
      const name = [...(display || email.split("@")[0])].slice(0, 120).join("");
      await connection.execute(`INSERT INTO khach_hang (ma_tk,ho_ten) VALUES (${accountIdSql},?)`, [id,name]);
      await connection.execute(`INSERT INTO tai_khoan_mang_xa_hoi (ma_tk,nha_cung_cap,provider_user_id) VALUES (${accountIdSql},'GOOGLE',?)`, [id,payload.sub]);
      account = { id, mat_khau: googleOnlyPassword, vai_tro: "CUSTOMER" };
    }
    const user = await getCurrentUser(account.id, connection);
    if (!user.ma_kh) throw new AccountError(403, "Hồ sơ khách hàng không khả dụng.");
    const session = await issueCustomerSession(connection,await lockSessionAccount(connection,account.id));
    await connection.commit();
    return { ...session, user };
  } catch (error) {
    await connection.rollback();
    if (["ER_DUP_ENTRY", "ER_LOCK_DEADLOCK"].includes(error.code)) throw new AccountError(409, "Tài khoản đã tồn tại hoặc đang được tạo. Vui lòng đăng nhập lại.");
    throw error;
  } finally { connection.release(); }
}

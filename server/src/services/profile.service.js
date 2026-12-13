import bcrypt from "bcrypt";
import db from "../config/database.js";
import { getCurrentUser, SALT_ROUNDS } from "./auth.service.js";
import { accountHasPassword, accountIdSql, bcryptHash, canComparePassword, localPasswordPrefix } from "./auth-session.js";
import { isExistingPassword, isNewPassword } from "../utils/auth-input.js";

export class AccountError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const profileFields = ["ho_ten", "so_dien_thoai", "gioi_tinh", "ngay_sinh"];
const passwordFields = ["mat_khau_cu", "mat_khau_moi", "xac_nhan_mat_khau"];

function requireFields(body, fields) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== fields.length ||
      fields.some(field => !Object.hasOwn(body, field))) throw new AccountError(400, "Dữ liệu gửi lên không hợp lệ.");
}

function profileInput(body) {
  requireFields(body, profileFields);
  const { ho_ten, so_dien_thoai, gioi_tinh, ngay_sinh } = body;
  const name = typeof ho_ten === "string" && ho_ten.trim();
  const phone = typeof so_dien_thoai === "string" ? so_dien_thoai.trim() : so_dien_thoai;
  if (!name || [...name].length > 120 || /[\u0000-\u001f\u007f]/u.test(name)) throw new AccountError(400, "Họ tên phải có từ 1 đến 120 ký tự.");
  if (phone !== null && phone !== "" && (typeof phone !== "string" || !/^\+?[0-9]{8,15}$/.test(phone))) {
    throw new AccountError(400, "Số điện thoại phải có 8 đến 15 chữ số, có thể bắt đầu bằng dấu +.");
  }
  if (gioi_tinh !== null && !["NAM", "NU", "KHAC"].includes(gioi_tinh)) throw new AccountError(400, "Giới tính không hợp lệ.");
  if (ngay_sinh !== null && ngay_sinh !== "") {
    const date = typeof ngay_sinh === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ngay_sinh) ? new Date(ngay_sinh) : null;
    const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    if (!date || !Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== ngay_sinh || ngay_sinh < "1900-01-01" || ngay_sinh > today) {
      throw new AccountError(400, "Ngày sinh không hợp lệ.");
    }
  }
  return [name, phone || null, gioi_tinh, ngay_sinh || null];
}

export async function updateCustomerProfile(id, body) {
  const values = profileInput(body);
  try {
    const [result] = await db.execute(`UPDATE khach_hang kh JOIN tai_khoan tk ON tk.ma_tk=kh.ma_tk
      SET kh.ho_ten=?, kh.so_dien_thoai=?, kh.gioi_tinh=?, kh.ngay_sinh=?
      WHERE tk.ma_tk=${accountIdSql} AND tk.vai_tro='CUSTOMER' AND tk.trang_thai='ACTIVE'`, [...values, id]);
    if (!result.affectedRows) throw new AccountError(403, "Hồ sơ khách hàng không khả dụng.");
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") throw new AccountError(409, "Số điện thoại đã được sử dụng.");
    throw error;
  }
  return getCurrentUser(id);
}

export async function changeCustomerPassword(id, body) {
  requireFields(body, passwordFields);
  const { mat_khau_cu: old, mat_khau_moi: next, xac_nhan_mat_khau: confirmation } = body;
  if (!isExistingPassword(old) || !isNewPassword(next) || next !== confirmation) {
    throw new AccountError(400, "Nhập mật khẩu hiện tại và xác nhận mật khẩu mới. Mật khẩu mới cần ít nhất 8 ký tự và tối đa 72 byte.");
  }
  const [[account]] = await db.execute(`SELECT tk.mat_khau, tk.vai_tro,
    EXISTS(SELECT 1 FROM tai_khoan_mang_xa_hoi s WHERE s.ma_tk=tk.ma_tk AND s.nha_cung_cap='GOOGLE') is_google_account
    FROM tai_khoan tk JOIN khach_hang kh ON kh.ma_tk=tk.ma_tk
    WHERE tk.ma_tk=${accountIdSql} AND tk.vai_tro='CUSTOMER' AND tk.trang_thai='ACTIVE'`, [id]);
  if (!account) throw new AccountError(403, "Hồ sơ khách hàng không khả dụng.");
  if (!accountHasPassword(account)) throw new AccountError(403, "Tài khoản này đăng nhập bằng Google. Bạn có thể quản lý mật khẩu tại Google.");
  const hash = bcryptHash(account.mat_khau);
  if (!canComparePassword(old, account.mat_khau) || !await bcrypt.compare(old, hash)) {
    throw new AccountError(400, "Mật khẩu hiện tại không chính xác.");
  }
  if (await bcrypt.compare(next, hash)) throw new AccountError(400, "Mật khẩu mới phải khác mật khẩu hiện tại.");
  const newHash = localPasswordPrefix + await bcrypt.hash(next, SALT_ROUNDS);
  const [result] = await db.execute(`UPDATE tai_khoan SET mat_khau=? WHERE ma_tk=${accountIdSql}
    AND vai_tro='CUSTOMER' AND trang_thai='ACTIVE' AND BINARY mat_khau=BINARY ?`, [newHash, id, account.mat_khau]);
  if (result.affectedRows !== 1) throw new AccountError(409, "Thông tin đăng nhập đã thay đổi. Vui lòng đăng nhập lại.");
}

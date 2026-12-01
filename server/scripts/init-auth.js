import "dotenv/config";
import mysql from "mysql2/promise";
import bcrypt from "bcrypt";

async function run() {
  const adminEmail = (process.env.ADMIN_INIT_EMAIL || "admin@eva.com").trim();
  const adminPassword = (process.env.ADMIN_INIT_PASSWORD || "").trim();
  const adminGoogleEmail = (process.env.ADMIN_GOOGLE_EMAIL || "").trim();

  if (!adminPassword) {
    throw new Error("Thiếu ADMIN_INIT_PASSWORD trong biến môi trường .env");
  }

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "fashion_shop",
  });

  // 1. Tạo bảng tai_khoan_mang_xa_hoi nếu chưa có
  await conn.query(`
    CREATE TABLE IF NOT EXISTS tai_khoan_mang_xa_hoi (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      ma_tk BIGINT UNSIGNED NOT NULL,
      nha_cung_cap VARCHAR(50) NOT NULL,
      provider_user_id VARCHAR(255) NOT NULL,
      ngay_tao DATETIME DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_mxh_tai_khoan FOREIGN KEY (ma_tk) REFERENCES tai_khoan(ma_tk) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  // 2. Tạo tài khoản Admin nếu chưa có
  const [admins] = await conn.query(
    "SELECT * FROM tai_khoan WHERE vai_tro = 'ADMIN' OR email = ?",
    [adminEmail]
  );

  if (admins.length === 0) {
    const hashedPass = await bcrypt.hash(adminPassword, 10);
    const [res] = await conn.query(
      `INSERT INTO tai_khoan (email, mat_khau, vai_tro, trang_thai, ngay_tao, ngay_cap_nhat)
       VALUES (?, ?, 'ADMIN', 'ACTIVE', NOW(), NOW())`,
      [adminEmail, hashedPass]
    );

    const adminTkId = res.insertId;
    await conn.query(
      `INSERT INTO khach_hang (ma_tk, ho_ten, so_dien_thoai)
       VALUES (?, 'Administrator', NULL)`,
      [adminTkId]
    );
  }

  // Nâng cấp tài khoản Google được chỉ định trong .env lên ADMIN (nếu có)
  if (adminGoogleEmail) {
    await conn.query(
      "UPDATE tai_khoan SET vai_tro = 'ADMIN' WHERE email = ?",
      [adminGoogleEmail]
    );
  }

  await conn.end();
}

run().catch((err) => {
  console.error("Init auth error:", err);
  process.exit(1);
});

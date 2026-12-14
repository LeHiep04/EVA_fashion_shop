/**
 * [File]: database.js
 * [Khu vực]: Backend Config
 * [Mô tả]: Khởi tạo MySQL Pool kết nối (mysql2/promise) dùng chung cho toàn Backend
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

import mysql from "mysql2/promise";

const db = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "fashion_shop",
  waitForConnections: true,
  connectionLimit: 5,
});

export default db;

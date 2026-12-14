/**
 * [File]: server.js
 * [Khu vực]: Backend Entry
 * [Mô tả]: Điểm khởi động HTTP server Express (đọc .env và lắng nghe PORT)
 * [Hàm / Thành phần chính]: PORT
 */
import "dotenv/config";
import app from "./app.js";

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Backend running: http://localhost:${PORT}`);
});
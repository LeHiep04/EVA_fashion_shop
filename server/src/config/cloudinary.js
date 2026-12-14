/**
 * [File]: cloudinary.js
 * [Khu vực]: Backend Config
 * [Mô tả]: Khởi tạo SDK Cloudinary từ biến môi trường CLOUDINARY_*
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

export default cloudinary;
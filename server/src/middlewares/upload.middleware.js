/**
 * [File]: upload.middleware.js
 * [Khu vực]: Backend Middleware
 * [Mô tả]: Middleware Multer memoryStorage: chỉ nhận ảnh JPG/PNG/WEBP, tối đa 5MB và 10 ảnh/lần
 * [Hàm / Thành phần chính]: storage, fileFilter, allowedTypes, upload
 */

import multer from "multer";

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
  ];

  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Chỉ hỗ trợ ảnh JPG, PNG hoặc WEBP."));
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 10,
  },
});

export default upload;

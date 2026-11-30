
import multer from "multer";

const storage = multer.memoryStorage();
export const maxImageBytes = 5 * 1024 * 1024;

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

export function createImageUpload(limits = { fileSize: maxImageBytes, files: 10 }) {
  return multer({ storage, fileFilter, limits });
}

export default createImageUpload();

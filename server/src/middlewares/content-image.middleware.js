import multer from "multer";
import { createImageUpload, maxImageBytes } from "./upload.middleware.js";

function hasImageSignature({ buffer, mimetype }) {
  switch (mimetype) {
    case "image/jpeg":
      return buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png":
      return buffer.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
    case "image/webp":
      return buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
    default:
      return false;
  }
}

export function contentImage(field, fields) {
  const parse = createImageUpload({ fileSize: maxImageBytes + 1, files: 1, fields, fieldSize: 10_000 }).single(field);

  return (req, res, next) => {
    parse(req, res, (error) => {
      if (error?.code === "LIMIT_FILE_SIZE" || req.file?.size > maxImageBytes) {
        return res.status(413).json({ success: false, message: "Ảnh không được vượt quá 5 MB." });
      }
      if (error) {
        const message = error instanceof multer.MulterError ? "Dữ liệu tải ảnh không hợp lệ." : error.message;
        return res.status(400).json({ success: false, message });
      }
      if (req.file && !hasImageSignature(req.file)) {
        return res.status(400).json({ success: false, message: "Nội dung ảnh phải đúng định dạng JPG, PNG hoặc WEBP." });
      }
      next();
    });
  };
}

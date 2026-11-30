import db from "../config/database.js";
import { cleanupUploadedImages, uploadImageToCloudinary } from "../services/cloudinary-upload.service.js";
import { contentError, contentText, contentUrl } from "../utils/storefront-content.js";

const textFields = [
  ["brand_name", "Tên thương hiệu", 80, true],
  ["tagline", "Tagline", 120],
  ["description", "Mô tả cửa hàng", 500],
  ["logo_url", "URL logo", 2048],
  ["contact_email", "Email liên hệ", 254],
  ["contact_phone", "Số điện thoại", 40],
  ["address", "Địa chỉ", 255],
  ["header_announcement", "Thông báo Header", 200],
  ["footer_copyright", "Copyright Footer", 200],
];
const columns = textFields.map(([field]) => field);

function settingsFields(body) {
  if (Object.keys(body).some((field) => !columns.includes(field))) {
    throw contentError(400, "Biểu mẫu có trường cài đặt không được hỗ trợ.");
  }

  const settings = Object.fromEntries(textFields.map(([field, label, max, required]) => [
    field, contentText(body[field], label, max, required),
  ]));
  const { contact_email: email, contact_phone: phone } = settings;
  if (email && !/^[^\s@<>]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)) {
    throw contentError(400, "Email liên hệ không hợp lệ.");
  }
  if (phone && (!/^\+?[\d(). -]+$/.test(phone) || phone.replace(/\D/g, "").length < 5)) {
    throw contentError(400, "Số điện thoại không hợp lệ.");
  }

  return settings;
}

export async function getStoreSettings(req, res, next) {
  try {
    const [[settings]] = await db.query(`SELECT ${columns.join(", ")} FROM store_settings WHERE id = 1`);
    if (!settings) throw contentError(404, "Chưa có cài đặt cửa hàng.");
    res.set("Cache-Control", "no-store").json({ success: true, data: settings });
  } catch (error) {
    next(error);
  }
}

export async function saveStoreSettings(req, res, next) {
  let uploaded;
  let settings;
  try {
    settings = settingsFields(req.body ?? {});
    if (req.file) {
      uploaded = await uploadImageToCloudinary(req.file, "eva-fashion/store-settings");
      settings.logo_url = uploaded.url;
    } else {
      settings.logo_url = contentUrl(settings.logo_url, "URL logo");
    }
    const [result] = await db.query(`
      UPDATE store_settings SET ${columns.map((field) => `${field} = ?`).join(", ")} WHERE id = 1
    `, columns.map((field) => settings[field]));
    if (!result.affectedRows) throw contentError(404, "Chưa có cài đặt cửa hàng.");
  } catch (error) {
    if (uploaded) await cleanupUploadedImages([uploaded.publicId]);
    return next(error);
  }

  res.json({ success: true, data: settings });
}

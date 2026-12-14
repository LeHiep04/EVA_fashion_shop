/**
 * [File]: settings.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module settings.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: DEFAULT_SETTINGS, ensureSettingsTable, normalizeSettingsRow, getStoreSettings, data, updateStoreSettings, file, current
 */
import db from "../config/database.js";
import { saveImageDualStorage } from "../utils/media-storage.js";

const DEFAULT_SETTINGS = {
  id: 1,
  ten_thuong_hieu: "EVA",
  tagline: "Thanh lịch & phong cách",
  mo_ta: "Tôn vinh vẻ đẹp riêng của bạn qua từng phong cách.",
  url_logo: "",
  duong_dan_logo_local: "",
  email_lien_he: "support@eva-fashion.vn",
  so_dien_thoai: "1900 0000",
  dia_chi: "",
  thong_bao_header: "Miễn phí vận chuyển cho đơn hàng từ 500.000đ",
  copyright_footer: "© 2026 EVA. Bảo lưu mọi quyền.",
};

let initialized = false;

async function ensureSettingsTable() {
  if (initialized) return;

  await db.query(`
    CREATE TABLE IF NOT EXISTS store_settings (
      id INT PRIMARY KEY DEFAULT 1,
      ten_thuong_hieu VARCHAR(150) NOT NULL DEFAULT 'EVA',
      tagline VARCHAR(255) NOT NULL DEFAULT 'Thanh lịch & phong cách',
      mo_ta TEXT,
      url_logo VARCHAR(500) DEFAULT '',
      duong_dan_logo_local VARCHAR(500) DEFAULT '',
      email_lien_he VARCHAR(150) DEFAULT 'support@eva-fashion.vn',
      so_dien_thoai VARCHAR(50) DEFAULT '1900 0000',
      dia_chi VARCHAR(255) DEFAULT '',
      thong_bao_header VARCHAR(255) DEFAULT 'Miễn phí vận chuyển cho đơn hàng từ 500.000đ',
      copyright_footer VARCHAR(255) DEFAULT '© 2026 EVA. Bảo lưu mọi quyền.',
      ngay_cap_nhat DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [rows] = await db.query("SELECT id FROM store_settings WHERE id = 1");
  if (rows.length === 0) {
    await db.query(
      `
        INSERT INTO store_settings (
          id, ten_thuong_hieu, tagline, mo_ta, url_logo, duong_dan_logo_local,
          email_lien_he, so_dien_thoai, dia_chi, thong_bao_header, copyright_footer
        )
        VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        DEFAULT_SETTINGS.ten_thuong_hieu,
        DEFAULT_SETTINGS.tagline,
        DEFAULT_SETTINGS.mo_ta,
        DEFAULT_SETTINGS.url_logo,
        DEFAULT_SETTINGS.duong_dan_logo_local,
        DEFAULT_SETTINGS.email_lien_he,
        DEFAULT_SETTINGS.so_dien_thoai,
        DEFAULT_SETTINGS.dia_chi,
        DEFAULT_SETTINGS.thong_bao_header,
        DEFAULT_SETTINGS.copyright_footer,
      ]
    );
  }

  initialized = true;
}

function normalizeSettingsRow(row) {
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    ...DEFAULT_SETTINGS,
    ...row,
    ten_thuong_hieu: row.ten_thuong_hieu ?? DEFAULT_SETTINGS.ten_thuong_hieu,
    tagline: row.tagline ?? DEFAULT_SETTINGS.tagline,
    mo_ta: row.mo_ta ?? "",
    url_logo: row.url_logo ?? "",
    duong_dan_logo_local: row.duong_dan_logo_local ?? "",
    email_lien_he: row.email_lien_he ?? "",
    so_dien_thoai: row.so_dien_thoai ?? "",
    dia_chi: row.dia_chi ?? "",
    thong_bao_header: row.thong_bao_header ?? "",
    copyright_footer: row.copyright_footer ?? "",
  };
}

/**
 * Lấy thông tin cài đặt cửa hàng (dùng cho cả trang khách và admin)
 */
export async function getStoreSettings(req, res, next) {
  try {
    await ensureSettingsTable();
    const [rows] = await db.query("SELECT * FROM store_settings WHERE id = 1 LIMIT 1");
    const data = normalizeSettingsRow(rows[0]);

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Cập nhật thông tin cài đặt cửa hàng & tải logo (Admin)
 */
export async function updateStoreSettings(req, res, next) {
  try {
    await ensureSettingsTable();

    const {
      ten_thuong_hieu,
      tagline,
      mo_ta,
      url_logo,
      email_lien_he,
      so_dien_thoai,
      dia_chi,
      thong_bao_header,
      copyright_footer,
    } = req.body;

    const file = req.file;

    if (!ten_thuong_hieu || !ten_thuong_hieu.trim()) {
      return res.status(400).json({
        success: false,
        message: "Tên thương hiệu không được để trống.",
      });
    }

    const [existingRows] = await db.query("SELECT * FROM store_settings WHERE id = 1 LIMIT 1");
    const current = existingRows[0] || DEFAULT_SETTINGS;

    let finalLogoUrl = typeof url_logo === "string" ? url_logo.trim() : current.url_logo || "";
    let finalLocalLogoPath = finalLogoUrl ? current.duong_dan_logo_local || "" : "";

    // Ảnh tải lên sẽ được ưu tiên nếu Admin chọn tệp
    if (file) {
      const saved = await saveImageDualStorage(file, {
        prefix: "logo",
        folder: "eva-fashion/logo",
        defaultExt: ".png",
      });
      finalLogoUrl = saved.url;
      finalLocalLogoPath = saved.localPath;
    }

    await db.query(
      `
        UPDATE store_settings
        SET ten_thuong_hieu = ?,
            tagline = ?,
            mo_ta = ?,
            url_logo = ?,
            duong_dan_logo_local = ?,
            email_lien_he = ?,
            so_dien_thoai = ?,
            dia_chi = ?,
            thong_bao_header = ?,
            copyright_footer = ?
        WHERE id = 1
      `,
      [
        ten_thuong_hieu.trim(),
        (tagline ?? "").trim(),
        (mo_ta ?? "").trim(),
        finalLogoUrl,
        finalLocalLogoPath,
        (email_lien_he ?? "").trim(),
        (so_dien_thoai ?? "").trim(),
        (dia_chi ?? "").trim(),
        (thong_bao_header ?? "").trim(),
        (copyright_footer ?? "").trim(),
      ]
    );

    const [updatedRows] = await db.query("SELECT * FROM store_settings WHERE id = 1 LIMIT 1");

    res.json({
      success: true,
      message: file
        ? "Đã lưu cài đặt cửa hàng và cập nhật logo mới thành công."
        : "Đã lưu cài đặt cửa hàng thành công.",
      data: normalizeSettingsRow(updatedRows[0]),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * [File]: banner.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module banner.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: getBanners, createBanner, file, saved, updateBanner, currentBanner, toggleBanner, deleteBanner
 */
import db from "../config/database.js";
import { saveImageDualStorage } from "../utils/media-storage.js";

/**
 * 1. Lấy danh sách banner (cho trang chủ và admin)
 */
export async function getBanners(req, res, next) {
  try {
    const { all } = req.query;
    let sql = "SELECT * FROM banner";
    if (!all) {
      sql += " WHERE trang_thai = 1";
    }
    sql += " ORDER BY thu_tu ASC, ngay_tao DESC";

    const [banners] = await db.query(sql);
    res.json({
      success: true,
      data: banners,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 2. Upload và lưu banner mới đồng bộ Local và Cloudinary
 */
export async function createBanner(req, res, next) {
  try {
    const { tieu_de, mo_ta, eyebrow, link_dieu_huong, nut_bam, thu_tu } = req.body;
    const file = req.file;

    if (!tieu_de?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập tiêu đề banner.",
      });
    }

    if (!file && !req.body.url_anh) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng chọn hình ảnh banner.",
      });
    }

    let url_anh = req.body.url_anh || "";
    let duong_dan_local = "";

    if (file) {
      const saved = await saveImageDualStorage(file, {
        prefix: "banner",
        folder: "eva-fashion/banners",
        defaultExt: ".jpg",
      });
      url_anh = saved.url;
      duong_dan_local = saved.localPath;
    }

    const [result] = await db.query(
      `
        INSERT INTO banner (tieu_de, mo_ta, eyebrow, url_anh, duong_dan_local, link_dieu_huong, nut_bam, thu_tu, trang_thai)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
      `,
      [
        tieu_de.trim(),
        mo_ta?.trim() || null,
        eyebrow?.trim() || null,
        url_anh,
        duong_dan_local || url_anh,
        link_dieu_huong?.trim() || "/products",
        nut_bam?.trim() || "KHÁM PHÁ NGAY",
        Number(thu_tu) || 1,
      ]
    );

    res.status(201).json({
      success: true,
      message: "Thêm Banner mới thành công (Đã lưu vào máy tính và Cloudinary).",
      data: {
        ma_banner: result.insertId,
        url_anh,
        duong_dan_local,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 3. Cập nhật banner
 */
export async function updateBanner(req, res, next) {
  try {
    const { id } = req.params;
    const { tieu_de, mo_ta, eyebrow, link_dieu_huong, nut_bam, thu_tu, trang_thai } = req.body;
    const file = req.file;

    const [existing] = await db.query("SELECT * FROM banner WHERE ma_banner = ?", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: "Không tìm thấy banner." });
    }

    const currentBanner = existing[0];
    let url_anh = currentBanner.url_anh;
    let duong_dan_local = currentBanner.duong_dan_local;

    if (file) {
      const saved = await saveImageDualStorage(file, {
        prefix: "banner",
        folder: "eva-fashion/banners",
        defaultExt: ".jpg",
      });
      url_anh = saved.url;
      duong_dan_local = saved.localPath;
    } else if (req.body.url_anh) {
      url_anh = req.body.url_anh;
    }

    await db.query(
      `
        UPDATE banner
        SET tieu_de = ?,
            mo_ta = ?,
            eyebrow = ?,
            url_anh = ?,
            duong_dan_local = ?,
            link_dieu_huong = ?,
            nut_bam = ?,
            thu_tu = ?,
            trang_thai = ?
        WHERE ma_banner = ?
      `,
      [
        tieu_de.trim(),
        mo_ta?.trim() || null,
        eyebrow?.trim() || null,
        url_anh,
        duong_dan_local || url_anh,
        link_dieu_huong?.trim() || "/products",
        nut_bam?.trim() || "KHÁM PHÁ NGAY",
        Number(thu_tu) || 1,
        trang_thai !== undefined ? Number(trang_thai) : currentBanner.trang_thai,
        id,
      ]
    );

    res.json({
      success: true,
      message: "Cập nhật Banner thành công.",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 4. Bật / Tắt trạng thái banner
 */
export async function toggleBanner(req, res, next) {
  try {
    const { id } = req.params;
    await db.query("UPDATE banner SET trang_thai = 1 - trang_thai WHERE ma_banner = ?", [id]);
    res.json({ success: true, message: "Đã thay đổi trạng thái banner." });
  } catch (error) {
    next(error);
  }
}

/**
 * 5. Xóa banner
 */
export async function deleteBanner(req, res, next) {
  try {
    const { id } = req.params;
    await db.query("DELETE FROM banner WHERE ma_banner = ?", [id]);
    res.json({ success: true, message: "Xóa banner thành công." });
  } catch (error) {
    next(error);
  }
}

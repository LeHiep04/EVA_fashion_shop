/**
 * [File]: clothing-rack.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module clothing-rack.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: DEFAULT_RACK_ITEMS, saveImageFile, saved, ensureClothingRackTable, matched, getClothingRack, createClothingRackItem, frontFile
 */
import db from "../config/database.js";
import { saveImageDualStorage } from "../utils/media-storage.js";
import { normalizeAlphanumeric } from "../utils/text.js";

const DEFAULT_RACK_ITEMS = [
  {
    ten_hien_thi: "Váy sơ mi be",
    nhan_hien_thi: "MỀM MẠI",
    anh_truoc: "/images/clothing-rack/vay_so_mi_be_front.webp",
    anh_nghieng: "/images/clothing-rack/vay_so_mi_be_side.webp",
    thu_tu: 1,
  },
  {
    ten_hien_thi: "Áo Blazer be",
    nhan_hien_thi: "ĐƯỜNG MAY TINH TẾ",
    anh_truoc: "/images/clothing-rack/blazer_be_front.webp",
    anh_nghieng: "/images/clothing-rack/blazer_be_side.webp",
    thu_tu: 2,
  },
  {
    ten_hien_thi: "Váy suông Minimal đen",
    nhan_hien_thi: "TỐI GIẢN",
    anh_truoc: "/images/clothing-rack/vay_suong_minimal_den_front.webp",
    anh_nghieng: "/images/clothing-rack/vay_suong_minimal_den_side.webp",
    thu_tu: 3,
  },
  {
    ten_hien_thi: "Chân váy xếp ly đen",
    nhan_hien_thi: "CƠ BẢN",
    anh_truoc: "/images/clothing-rack/chan_vay_xep_ly_den_front.webp",
    anh_nghieng: "/images/clothing-rack/chan_vay_xep_ly_den_side.webp",
    thu_tu: 4,
  },
  {
    ten_hien_thi: "Váy Y2K xám",
    nhan_hien_thi: "PHONG CÁCH Y2K",
    anh_truoc: "/images/clothing-rack/vay_y2k_xam_front.webp",
    anh_nghieng: "/images/clothing-rack/vay_y2k_xam_side.webp",
    thu_tu: 5,
  },
];

async function saveImageFile(file, prefix) {
  const saved = await saveImageDualStorage(file, {
    prefix,
    folder: "eva-fashion/clothing-rack",
    defaultExt: ".webp",
  });
  return saved.url;
}

let initialized = false;

async function ensureClothingRackTable() {
  if (initialized) return;

  await db.query(`
    CREATE TABLE IF NOT EXISTS clothing_rack (
      ma_item INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      ma_sp BIGINT UNSIGNED NULL,
      ten_hien_thi VARCHAR(160) NOT NULL,
      nhan_hien_thi VARCHAR(120) DEFAULT '',
      anh_truoc VARCHAR(500) NOT NULL,
      anh_nghieng VARCHAR(500) NOT NULL,
      thu_tu INT NOT NULL DEFAULT 1,
      trang_thai TINYINT(1) NOT NULL DEFAULT 1,
      ngay_tao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      ngay_cap_nhat DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [existing] = await db.query("SELECT COUNT(*) AS total FROM clothing_rack");
  if ((existing[0]?.total || 0) === 0) {
    let products = [];
    try {
      const [prodRows] = await db.query("SELECT ma_sp, ten_sp FROM san_pham");
      products = prodRows;
    } catch {
      products = [];
    }

    for (const item of DEFAULT_RACK_ITEMS) {
      const matched = products.find(
        (p) => normalizeAlphanumeric(p.ten_sp) === normalizeAlphanumeric(item.ten_hien_thi)
      );
      await db.query(
        `
          INSERT INTO clothing_rack (ma_sp, ten_hien_thi, nhan_hien_thi, anh_truoc, anh_nghieng, thu_tu, trang_thai)
          VALUES (?, ?, ?, ?, ?, ?, 1)
        `,
        [
          matched ? matched.ma_sp : null,
          item.ten_hien_thi,
          item.nhan_hien_thi,
          item.anh_truoc,
          item.anh_nghieng,
          item.thu_tu,
        ]
      );
    }
  }

  initialized = true;
}

/**
 * 1. Lấy danh sách Clothing Rack (public chỉ lấy trang_thai = 1, admin lấy tất cả)
 */
export async function getClothingRack(req, res, next) {
  try {
    await ensureClothingRackTable();
    const { all } = req.query;

    let sql = `
      SELECT
        cr.*,
        sp.ten_sp AS ten_san_pham,
        sp.gia,
        sp.gia_khuyen_mai,
        sp.trang_thai AS trang_thai_san_pham
      FROM clothing_rack cr
      LEFT JOIN san_pham sp ON cr.ma_sp = sp.ma_sp
    `;

    if (!all) {
      sql += " WHERE cr.trang_thai = 1";
    }

    sql += " ORDER BY cr.thu_tu ASC, cr.ma_item ASC";

    const [rows] = await db.query(sql);

    res.json({
      success: true,
      data: rows,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 2. Thêm trang phục mới vào Clothing Rack
 */
export async function createClothingRackItem(req, res, next) {
  try {
    await ensureClothingRackTable();

    const { ma_sp, ten_hien_thi, nhan_hien_thi, anh_truoc, anh_nghieng, thu_tu, trang_thai } =
      req.body;

    if (!ten_hien_thi || !ten_hien_thi.trim()) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập tên hiển thị của trang phục.",
      });
    }

    const frontFile = req.files?.front_image?.[0];
    const sideFile = req.files?.side_image?.[0];

    let finalFront = (anh_truoc || "").trim();
    let finalSide = (anh_nghieng || "").trim();

    if (frontFile) {
      finalFront = await saveImageFile(frontFile, "rack-front");
    }
    if (sideFile) {
      finalSide = await saveImageFile(sideFile, "rack-side");
    }

    if (!finalFront) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng cung cấp ảnh góc chính diện.",
      });
    }

    // Nếu không có ảnh góc nghiêng thì dùng tạm ảnh chính diện
    if (!finalSide) {
      finalSide = finalFront;
    }

    const [maxRows] = await db.query("SELECT COALESCE(MAX(thu_tu), 0) AS max_order FROM clothing_rack");
    const nextOrder = Number(thu_tu) || (maxRows[0]?.max_order || 0) + 1;

    const [result] = await db.query(
      `
        INSERT INTO clothing_rack (ma_sp, ten_hien_thi, nhan_hien_thi, anh_truoc, anh_nghieng, thu_tu, trang_thai)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      [
        ma_sp ? Number(ma_sp) : null,
        ten_hien_thi.trim(),
        (nhan_hien_thi || "").trim().toUpperCase(),
        finalFront,
        finalSide,
        nextOrder,
        trang_thai !== undefined ? Number(trang_thai) : 1,
      ]
    );

    res.status(201).json({
      success: true,
      message: "Đã thêm trang phục vào Clothing Rack.",
      data: { ma_item: result.insertId },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 3. Cập nhật trang phục trong Clothing Rack
 */
export async function updateClothingRackItem(req, res, next) {
  try {
    await ensureClothingRackTable();

    const { id } = req.params;
    const { ma_sp, ten_hien_thi, nhan_hien_thi, anh_truoc, anh_nghieng, thu_tu, trang_thai } =
      req.body;

    const [existing] = await db.query("SELECT * FROM clothing_rack WHERE ma_item = ?", [id]);
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy trang phục trong Clothing Rack.",
      });
    }

    const current = existing[0];
    if (!ten_hien_thi || !ten_hien_thi.trim()) {
      return res.status(400).json({
        success: false,
        message: "Tên hiển thị không được để trống.",
      });
    }

    const frontFile = req.files?.front_image?.[0];
    const sideFile = req.files?.side_image?.[0];

    let finalFront =
      typeof anh_truoc === "string" && anh_truoc.trim() ? anh_truoc.trim() : current.anh_truoc;
    let finalSide =
      typeof anh_nghieng === "string" && anh_nghieng.trim()
        ? anh_nghieng.trim()
        : current.anh_nghieng;

    if (frontFile) {
      finalFront = await saveImageFile(frontFile, "rack-front");
    }
    if (sideFile) {
      finalSide = await saveImageFile(sideFile, "rack-side");
    }

    await db.query(
      `
        UPDATE clothing_rack
        SET ma_sp = ?,
            ten_hien_thi = ?,
            nhan_hien_thi = ?,
            anh_truoc = ?,
            anh_nghieng = ?,
            thu_tu = ?,
            trang_thai = ?
        WHERE ma_item = ?
      `,
      [
        ma_sp ? Number(ma_sp) : null,
        ten_hien_thi.trim(),
        (nhan_hien_thi ?? "").trim().toUpperCase(),
        finalFront,
        finalSide,
        Number(thu_tu) || current.thu_tu,
        trang_thai !== undefined ? Number(trang_thai) : current.trang_thai,
        id,
      ]
    );

    res.json({
      success: true,
      message: "Đã cập nhật trang phục thành công.",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 4. Ẩn / Hiện trang phục
 */
export async function toggleClothingRackItem(req, res, next) {
  try {
    await ensureClothingRackTable();
    const { id } = req.params;

    const [existing] = await db.query("SELECT trang_thai FROM clothing_rack WHERE ma_item = ?", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: "Không tìm thấy trang phục." });
    }

    const nextStatus = existing[0].trang_thai ? 0 : 1;
    await db.query("UPDATE clothing_rack SET trang_thai = ? WHERE ma_item = ?", [nextStatus, id]);

    res.json({
      success: true,
      message: nextStatus ? "Đã hiện trang phục trên trang chủ." : "Đã ẩn trang phục khỏi trang chủ.",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 5. Đổi thứ tự danh sách Clothing Rack
 */
export async function reorderClothingRack(req, res, next) {
  try {
    await ensureClothingRackTable();
    const { orderedIds } = req.body;

    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Danh sách thứ tự không hợp lệ.",
      });
    }

    for (let i = 0; i < orderedIds.length; i += 1) {
      await db.query("UPDATE clothing_rack SET thu_tu = ? WHERE ma_item = ?", [
        i + 1,
        Number(orderedIds[i]),
      ]);
    }

    res.json({
      success: true,
      message: "Đã đổi thứ tự",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * 6. Xóa trang phục khỏi Clothing Rack
 */
export async function deleteClothingRackItem(req, res, next) {
  try {
    await ensureClothingRackTable();
    const { id } = req.params;

    await db.query("DELETE FROM clothing_rack WHERE ma_item = ?", [id]);

    // Chuẩn hóa lại số thứ tự 1..N
    const [remaining] = await db.query(
      "SELECT ma_item FROM clothing_rack ORDER BY thu_tu ASC, ma_item ASC"
    );
    for (let i = 0; i < remaining.length; i += 1) {
      await db.query("UPDATE clothing_rack SET thu_tu = ? WHERE ma_item = ?", [
        i + 1,
        remaining[i].ma_item,
      ]);
    }

    res.json({
      success: true,
      message: "Đã xóa trang phục khỏi Clothing Rack.",
    });
  } catch (error) {
    next(error);
  }
}

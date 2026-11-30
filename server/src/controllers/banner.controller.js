import db from "../config/database.js";
import { cleanupUploadedImages, uploadImageToCloudinary } from "../services/cloudinary-upload.service.js";
import { contentError, contentInteger, contentText, contentUrl } from "../utils/storefront-content.js";

const folder = "eva-fashion/banners";
const publicColumns = "id, image_url, title, eyebrow, description, button, link";

function visibility(value) {
  if (value !== "VISIBLE" && value !== "HIDDEN") throw contentError(400, "Trạng thái banner không hợp lệ.");
  return value;
}

function fields(body) {
  const button = contentText(body.button, "Chữ nút CTA", 80);
  const link = contentUrl(body.link, "URL CTA");
  if (Boolean(button) !== Boolean(link)) throw contentError(400, "Nhập cả chữ nút và URL để hiển thị CTA.");

  return [
    contentText(body.title, "Tiêu đề", 180, true),
    contentText(body.eyebrow, "Eyebrow", 120),
    contentText(body.description, "Mô tả", 500),
    button,
    link,
    contentInteger(body.thu_tu, "Thứ tự", 4_294_967_295),
    visibility(body.trang_thai),
  ];
}

function bannerId(req) {
  return contentInteger(req.params.id, "Mã banner");
}

function checkBanner(result) {
  if (!result.affectedRows) throw contentError(404, "Không tìm thấy banner.");
}

export async function getPublicBanners(req, res, next) {
  try {
    const [rows] = await db.query(`
      SELECT ${publicColumns} FROM banners
      WHERE deleted_at IS NULL AND trang_thai = 'VISIBLE' ORDER BY thu_tu, id
    `);
    res.set("Cache-Control", "no-store").json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
}

export async function getAdminBanners(req, res, next) {
  try {
    const [rows] = await db.query(`
      SELECT ${publicColumns}, thu_tu, trang_thai FROM banners WHERE deleted_at IS NULL ORDER BY thu_tu, id
    `);
    res.set("Cache-Control", "no-store").json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
}

export async function saveBanner(req, res, next) {
  let uploaded;
  let result;
  const creating = req.params.id === undefined;

  try {
    const id = creating ? null : bannerId(req);
    const values = fields(req.body ?? {});
    if (creating && !req.file) throw contentError(400, "Vui lòng chọn ảnh desktop.");
    if (req.file) uploaded = await uploadImageToCloudinary(req.file, folder);

    if (creating) {
      [result] = await db.query(`
        INSERT INTO banners (title, eyebrow, description, button, link, thu_tu, trang_thai, image_url)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `, [...values, uploaded.url]);
    } else {
      [result] = await db.query(`
        UPDATE banners SET title = ?, eyebrow = ?, description = ?, button = ?, link = ?, thu_tu = ?,
          trang_thai = ?, image_url = COALESCE(?, image_url)
        WHERE id = ? AND deleted_at IS NULL
      `, [...values, uploaded?.url ?? null, id]);
      checkBanner(result);
    }
  } catch (error) {
    if (uploaded) await cleanupUploadedImages([uploaded.publicId]);
    return next(error);
  }

  return creating
    ? res.status(201).json({ success: true, data: { id: result.insertId } })
    : res.json({ success: true });
}

export async function setBannerVisibility(req, res, next) {
  try {
    const [result] = await db.query("UPDATE banners SET trang_thai = ? WHERE id = ? AND deleted_at IS NULL", [
      visibility(req.body?.trang_thai), bannerId(req),
    ]);
    checkBanner(result);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
}

export async function deleteBanner(req, res, next) {
  try {
    // Retain the seed key so reapplying the migration cannot restore a removed banner.
    const [result] = await db.query("UPDATE banners SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL", [bannerId(req)]);
    checkBanner(result);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
}

export async function moveBanner(req, res, next) {
  let connection;
  try {
    const id = bannerId(req);
    const direction = req.body?.direction;
    if (direction !== "up" && direction !== "down") throw contentError(400, "Hướng sắp xếp không hợp lệ.");

    connection = await db.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.query("SELECT id, thu_tu FROM banners WHERE deleted_at IS NULL ORDER BY thu_tu, id FOR UPDATE");
    const from = rows.findIndex((row) => row.id === id);
    if (from === -1) throw contentError(404, "Không tìm thấy banner.");
    const to = from + (direction === "up" ? -1 : 1);
    if (to >= 0 && to < rows.length) {
      [rows[from], rows[to]] = [rows[to], rows[from]];
      const changed = rows.map((row, index) => ({ ...row, order: index + 1 })).filter((row) => row.order !== row.thu_tu);
      await connection.query(`
        UPDATE banners SET thu_tu = CASE id ${changed.map(() => "WHEN ? THEN ?").join(" ")} END WHERE id IN (?)
      `, [...changed.flatMap((row) => [row.id, row.order]), changed.map((row) => row.id)]);
    }
    await connection.commit();
    res.json({ success: true });
  } catch (error) {
    await connection?.rollback().catch(() => {});
    next(error);
  } finally {
    connection?.release();
  }
}

import db from "../config/database.js";
import { applyActiveSaleToProduct, getActiveSaleCampaigns } from "../services/product-sale.service.js";
import {
  cleanupUploadedImages,
  uploadImageToCloudinary,
} from "../services/cloudinary-upload.service.js";

const imageFolder = "eva-fashion/clothing-rack";
const maxOrder = 4294967295;

function requestError(status, message) {
  return Object.assign(new Error(message), { status });
}

function positiveInteger(value, max, message) {
  const number = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value))
    ? Number(value)
    : NaN;

  if (!Number.isSafeInteger(number) || number < 1 || number > max) {
    throw requestError(400, message);
  }
  return number;
}

function rackItemId(value) {
  return positiveInteger(value, Number.MAX_SAFE_INTEGER, "Mã mục tủ đồ không hợp lệ.");
}

function visibility(value) {
  if (value !== "VISIBLE" && value !== "HIDDEN") {
    throw requestError(400, "Trạng thái tủ đồ không hợp lệ.");
  }
  return value;
}

function rackFields(body) {
  const { ma_sp, ten_hien_thi, nhan_mo_ta = "", thu_tu, trang_thai } = body;
  const name = typeof ten_hien_thi === "string" ? ten_hien_thi.trim() : "";
  const label = typeof nhan_mo_ta === "string" ? nhan_mo_ta.trim() : null;

  if (!name || [...name].length > 180) {
    throw requestError(400, "Tên hiển thị phải có từ 1 đến 180 ký tự.");
  }
  if (label === null || [...label].length > 120) {
    throw requestError(400, "Nhãn mô tả tối đa 120 ký tự.");
  }

  return [
    positiveInteger(ma_sp, Number.MAX_SAFE_INTEGER, "Mã sản phẩm không hợp lệ."),
    name,
    label,
    positiveInteger(thu_tu, maxOrder, "Thứ tự phải là số nguyên từ 1 đến 4294967295."),
    visibility(trang_thai),
  ];
}

function isSupportedImage({ buffer, mimetype }) {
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

async function listRack(publicOnly) {
  const [rows] = await db.query(`
    SELECT rack.*, p.ma_sp AS product_id, p.ten_sp, p.gia, p.ma_dm,
      p.gia_khuyen_mai, p.trang_thai AS product_status
    FROM clothing_rack_items AS rack
    LEFT JOIN san_pham AS p ON p.ma_sp = rack.ma_sp
      ${publicOnly ? "AND p.trang_thai IN ('NEW', 'ON_SALE')" : ""}
    ${publicOnly ? "WHERE rack.trang_thai = 'VISIBLE'" : ""}
    ORDER BY rack.thu_tu, rack.id
  `);

  const campaigns = publicOnly ? await getActiveSaleCampaigns() : [];
  return rows.map(({ product_id, ma_dm, ten_sp, gia, gia_khuyen_mai, product_status, ...rack }) => {
    const product = product_id === null ? null : {
      ma_sp: product_id, ten_sp, gia, gia_khuyen_mai, trang_thai: product_status,
    };
    return {
      ...rack,
      product: publicOnly && product ? applyActiveSaleToProduct({ ...product, ma_dm }, campaigns) : product,
    };
  });
}

export async function getPublicClothingRack(req, res, next) {
  try {
    res.set("Cache-Control", "no-store");
    res.json({ success: true, data: await listRack(true) });
  } catch (error) {
    next(error);
  }
}

export async function getAdminClothingRack(req, res, next) {
  try {
    res.set("Cache-Control", "no-store");
    res.json({ success: true, data: await listRack(false) });
  } catch (error) {
    next(error);
  }
}

export async function saveClothingRackItem(req, res, next) {
  const uploadedIds = [];

  try {
    const id = req.params.id === undefined ? null : rackItemId(req.params.id);
    const fields = rackFields(req.body ?? {});
    const front = req.files?.front_image?.[0];
    const side = req.files?.side_image?.[0];

    if (id === null && (!front || !side)) {
      throw requestError(400, "Vui lòng tải lên cả ảnh mặt trước và ảnh mặt nghiêng.");
    }
    if ([front, side].some((file) => file && !isSupportedImage(file))) {
      throw requestError(400, "Nội dung ảnh phải đúng định dạng JPG, PNG hoặc WEBP.");
    }

    const [products] = await db.query("SELECT ma_sp FROM san_pham WHERE ma_sp = ?", [fields[0]]);
    if (!products.length) {
      throw requestError(400, "Sản phẩm đã chọn không còn tồn tại.");
    }

    const imageUrls = [];
    for (const file of [front, side]) {
      const asset = file && await uploadImageToCloudinary(file, imageFolder);
      if (asset) uploadedIds.push(asset.publicId);
      imageUrls.push(asset?.url ?? null);
    }

    if (id === null) {
      const [result] = await db.query(`
        INSERT INTO clothing_rack_items
          (ma_sp, ten_hien_thi, nhan_mo_ta, thu_tu, trang_thai, front_image_url, side_image_url)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [...fields, ...imageUrls]);
      return res.status(201).json({ success: true, data: { id: result.insertId } });
    }

    const [result] = await db.query(`
      UPDATE clothing_rack_items
      SET ma_sp = ?, ten_hien_thi = ?, nhan_mo_ta = ?, thu_tu = ?, trang_thai = ?,
        front_image_url = COALESCE(?, front_image_url), side_image_url = COALESCE(?, side_image_url)
      WHERE id = ?
    `, [...fields, ...imageUrls, id]);
    if (!result.affectedRows) throw requestError(404, "Không tìm thấy mục tủ đồ.");

    res.json({ success: true });
  } catch (error) {
    await cleanupUploadedImages(uploadedIds);
    next(error.code === "ER_NO_REFERENCED_ROW_2"
      ? requestError(400, "Sản phẩm đã chọn không còn tồn tại.")
      : error);
  }
}

export async function setClothingRackVisibility(req, res, next) {
  try {
    const id = rackItemId(req.params.id);
    const status = visibility(req.body?.trang_thai);
    const [result] = await db.query("UPDATE clothing_rack_items SET trang_thai = ? WHERE id = ?", [status, id]);
    if (!result.affectedRows) throw requestError(404, "Không tìm thấy mục tủ đồ.");

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
}

export async function moveClothingRackItem(req, res, next) {
  let connection;

  try {
    const id = rackItemId(req.params.id);
    const direction = req.body?.direction;
    if (direction !== "up" && direction !== "down") {
      throw requestError(400, "Hướng sắp xếp không hợp lệ.");
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.query("SELECT id, thu_tu FROM clothing_rack_items ORDER BY thu_tu, id FOR UPDATE");
    const from = rows.findIndex((row) => row.id === id);
    if (from === -1) throw requestError(404, "Không tìm thấy mục tủ đồ.");

    const to = from + (direction === "up" ? -1 : 1);
    if (to >= 0 && to < rows.length) {
      [rows[from], rows[to]] = [rows[to], rows[from]];

      const changes = rows
        .map((row, index) => ({ ...row, order: index + 1 }))
        .filter((row) => row.thu_tu !== row.order);

      await connection.query(`
        UPDATE clothing_rack_items
        SET thu_tu = CASE id ${changes.map(() => "WHEN ? THEN ?").join(" ")} END
        WHERE id IN (?)
      `, [...changes.flatMap((row) => [row.id, row.order]), changes.map((row) => row.id)]);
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

export async function deleteClothingRackItem(req, res, next) {
  try {
    const id = rackItemId(req.params.id);
    const [result] = await db.query("DELETE FROM clothing_rack_items WHERE id = ?", [id]);
    if (!result.affectedRows) throw requestError(404, "Không tìm thấy mục tủ đồ.");

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
}

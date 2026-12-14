/**
 * [File]: product-helpers.js
 * [Khu vực]: Backend Utils
 * [Mô tả]: Helper kiểm tra/tạo bảng bang_size_san_pham và chuẩn hóa dữ liệu sản phẩm
 * [Hàm / Thành phần chính]: ensureSizeGuideTable, parseSizeGuide, sizeIds, sizeId, value, saveProductSizeGuide
 */
let sizeGuideTableReady = false;

export async function ensureSizeGuideTable(dbPool) {
  if (sizeGuideTableReady) return;
  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS bang_size_san_pham (
      ma_bang_size BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      ma_sp BIGINT UNSIGNED NOT NULL,
      ma_size INT UNSIGNED NOT NULL,
      chieu_cao_min DECIMAL(5,2) NULL,
      chieu_cao_max DECIMAL(5,2) NULL,
      can_nang_min DECIMAL(5,2) NULL,
      can_nang_max DECIMAL(5,2) NULL,
      vong_nguc DECIMAL(5,2) NULL,
      vong_eo DECIMAL(5,2) NULL,
      ghi_chu VARCHAR(255) NULL,
      UNIQUE KEY uq_bssp_sp_size (ma_sp, ma_size),
      CONSTRAINT fk_bssp_sp FOREIGN KEY (ma_sp)
        REFERENCES san_pham(ma_sp)
        ON UPDATE CASCADE ON DELETE CASCADE,
      CONSTRAINT fk_bssp_size FOREIGN KEY (ma_size)
        REFERENCES kich_thuoc(ma_size)
        ON UPDATE CASCADE ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [cols] = await dbPool.query(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'bang_size_san_pham'
       AND COLUMN_NAME = 'ma_bang_size'`
  );

  if (cols.length === 0) {
    await dbPool.query(`
      ALTER TABLE bang_size_san_pham
      ADD UNIQUE KEY uq_bssp_sp_size (ma_sp, ma_size),
      DROP PRIMARY KEY,
      ADD COLUMN ma_bang_size BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST
    `);
  }

  sizeGuideTableReady = true;
}

export function parseSizeGuide(rawSizeGuide) {
  let sizeGuide = [];

  try {
    sizeGuide =
      typeof rawSizeGuide === "string"
        ? JSON.parse(rawSizeGuide || "[]")
        : rawSizeGuide || [];
  } catch {
    throw new Error("Dữ liệu bảng size không hợp lệ.");
  }

  if (!Array.isArray(sizeGuide)) {
    throw new Error("Dữ liệu bảng size phải là một danh sách.");
  }

  const sizeIds = [];

  for (const item of sizeGuide) {
    const sizeId = Number(item.ma_size);

    if (!Number.isInteger(sizeId) || sizeId <= 0) {
      throw new Error("Kích thước trong bảng size không hợp lệ.");
    }

    if (sizeIds.includes(sizeId)) {
      throw new Error("Không được nhập trùng size trong bảng tư vấn.");
    }

    sizeIds.push(sizeId);

    for (const field of [
      "chieu_cao_min",
      "chieu_cao_max",
      "can_nang_min",
      "can_nang_max",
      "vong_nguc",
      "vong_eo",
    ]) {
      const value = item[field];

      if (
        value !== "" &&
        value !== null &&
        value !== undefined &&
        (!Number.isFinite(Number(value)) || Number(value) < 0)
      ) {
        throw new Error(`Thông tin ${field} không hợp lệ.`);
      }
    }

    if (
      item.chieu_cao_min &&
      item.chieu_cao_max &&
      Number(item.chieu_cao_min) > Number(item.chieu_cao_max)
    ) {
      throw new Error("Chiều cao tối thiểu không được lớn hơn tối đa.");
    }

    if (
      item.can_nang_min &&
      item.can_nang_max &&
      Number(item.can_nang_min) > Number(item.can_nang_max)
    ) {
      throw new Error("Cân nặng tối thiểu không được lớn hơn tối đa.");
    }
  }

  return sizeGuide;
}

export async function saveProductSizeGuide(connection, productId, sizeGuide) {
  for (const item of sizeGuide) {
    await connection.query(
      `INSERT INTO bang_size_san_pham (
        ma_sp,
        ma_size,
        chieu_cao_min,
        chieu_cao_max,
        can_nang_min,
        can_nang_max,
        vong_nguc,
        vong_eo,
        ghi_chu
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        productId,
        Number(item.ma_size),
        item.chieu_cao_min || null,
        item.chieu_cao_max || null,
        item.can_nang_min || null,
        item.can_nang_max || null,
        item.vong_nguc || null,
        item.vong_eo || null,
        item.ghi_chu?.trim() || null,
      ]
    );
  }
}

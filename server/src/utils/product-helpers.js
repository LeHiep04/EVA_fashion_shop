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

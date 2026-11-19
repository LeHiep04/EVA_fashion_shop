
import db from "../config/database.js";

const createError = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

export const createCheckoutOrder = async (ma_tk, data) => {
  const { ma_dia_chi, ghi_chu, items } = data;

  if (!Array.isArray(items) || items.length === 0) {
    throw createError("Giỏ hàng đang trống.");
  }

  if (items.length > 50) {
    throw createError("Giỏ hàng có quá nhiều sản phẩm.");
  }

  if (!Number.isSafeInteger(Number(ma_dia_chi)) || Number(ma_dia_chi) <= 0) {
    throw createError("Vui lòng chọn địa chỉ nhận hàng.");
  }

  if (ghi_chu != null && (typeof ghi_chu !== "string" || ghi_chu.length > 500)) {
    throw createError("Ghi chú không hợp lệ.");
  }

  const normalizedItems = new Map();

  for (const item of items) {
    const variantId = Number(item.ma_bien_the);
    const quantity = Number(item.so_luong);

    if (
      !Number.isSafeInteger(variantId) ||
      variantId <= 0 ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    ) {
      throw createError("Thông tin sản phẩm trong giỏ hàng không hợp lệ.");
    }

    normalizedItems.set(
      variantId,
      (normalizedItems.get(variantId) || 0) + quantity
    );
  }

  for (const quantity of normalizedItems.values()) {
    if (!Number.isSafeInteger(quantity) || quantity > 999) {
      throw createError("Số lượng sản phẩm không hợp lệ.");
    }
  }

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [customers] = await connection.query(
      `SELECT ma_kh FROM khach_hang WHERE ma_tk = ? LIMIT 1`,
      [ma_tk]
    );

    if (!customers.length) {
      throw createError("Không tìm thấy thông tin khách hàng.", 404);
    }

    const ma_kh = customers[0].ma_kh;

    const [addresses] = await connection.query(
      `SELECT ma_dia_chi
       FROM dia_chi
       WHERE ma_dia_chi = ? AND ma_kh = ?
       FOR UPDATE`,
      [ma_dia_chi, ma_kh]
    );

    if (!addresses.length) {
      throw createError("Địa chỉ nhận hàng không hợp lệ.", 400);
    }

    const orderItems = [];
    let tam_tinh = 0;

    for (const [variantId, quantity] of normalizedItems) {
      const [variants] = await connection.query(
        `SELECT
           bt.ma_bien_the,
           bt.sku,
           bt.so_luong_ton,
           bt.gia_rieng,
           sp.ten_sp,
           sp.gia,
           sp.gia_khuyen_mai,
           sp.trang_thai
         FROM bien_the_san_pham bt
         INNER JOIN san_pham sp ON bt.ma_sp = sp.ma_sp
         WHERE bt.ma_bien_the = ?
           AND bt.trang_thai = 1
         FOR UPDATE`,
        [variantId]
      );

      if (!variants.length || variants[0].trang_thai === "HIDDEN") {
        throw createError(`Sản phẩm có mã biến thể ${variantId} không còn kinh doanh.`);
      }

      const variant = variants[0];

      if (variant.so_luong_ton < quantity) {
        throw createError(
          `Sản phẩm ${variant.ten_sp} không đủ tồn kho. Hiện còn ${variant.so_luong_ton} sản phẩm.`
        );
      }

      const price = Number(
        variant.gia_rieng ??
        variant.gia_khuyen_mai ??
        variant.gia
      );

      if (!Number.isFinite(price) || price < 0) {
        throw createError("Giá sản phẩm không hợp lệ.");
      }

      const thanh_tien = Math.round(price * quantity * 100) / 100;

      tam_tinh += thanh_tien;

      orderItems.push({
        ma_bien_the: variant.ma_bien_the,
        ten_san_pham: variant.ten_sp,
        sku: variant.sku,
        don_gia: price,
        so_luong: quantity,
        thanh_tien,
      });
    }

    tam_tinh = Math.round(tam_tinh * 100) / 100;

    // Phí vận chuyển tạm thời bằng 0, chưa áp dụng voucher.
    const phi_van_chuyen = 0;
    const tien_giam = 0;
    const tong_tien = tam_tinh + phi_van_chuyen - tien_giam;

    const [orderResult] = await connection.query(
      `INSERT INTO don_hang
       (ma_kh, ma_dia_chi, tam_tinh, tien_giam,
        phi_van_chuyen, tong_tien, trang_thai, ghi_chu)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
      [
        ma_kh,
        ma_dia_chi,
        tam_tinh,
        tien_giam,
        phi_van_chuyen,
        tong_tien,
        ghi_chu?.trim() || null,
      ]
    );

    const ma_dh = orderResult.insertId;

    for (const item of orderItems) {
      await connection.query(
        `INSERT INTO chi_tiet_don_hang
         (ma_dh, ma_bien_the, ten_san_pham, sku,
          don_gia, so_luong, thanh_tien)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          ma_dh,
          item.ma_bien_the,
          item.ten_san_pham,
          item.sku,
          item.don_gia,
          item.so_luong,
          item.thanh_tien,
        ]
      );

      const [stockResult] = await connection.query(
        `UPDATE bien_the_san_pham
         SET so_luong_ton = so_luong_ton - ?
         WHERE ma_bien_the = ?
           AND trang_thai = 1
           AND so_luong_ton >= ?`,
        [item.so_luong, item.ma_bien_the, item.so_luong]
      );

      if (stockResult.affectedRows !== 1) {
        throw createError("Tồn kho đã thay đổi. Vui lòng thử đặt hàng lại.", 409);
      }
    }

    await connection.query(
      `INSERT INTO thanh_toan
       (ma_dh, phuong_thuc, so_tien, trang_thai)
       VALUES (?, 'COD', ?, 'PENDING')`,
      [ma_dh, tong_tien]
    );

    await connection.commit();

    return {
      ma_dh,
      tam_tinh,
      tien_giam,
      phi_van_chuyen,
      tong_tien,
      trang_thai: "PENDING",
      phuong_thuc: "COD",
      chi_tiet: orderItems,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

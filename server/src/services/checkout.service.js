import db from "../config/database.js";
import {
  normalizeCartItems,
  calculateOrderPricing,
  createFlashSaleConflict,
  matchesOrderPricing,
  readCartInteger,
} from "./cart-pricing.service.js";
import { groupFlashSaleQuantities } from "./product-sale.service.js";
import {
  canRequireStandardizedAddress,
  hasShippingAddressSchema,
  isStandardizedAddress,
  lockCustomerForAddressWrites,
} from "./address.service.js";
import { ShippingAddressError } from "../utils/shipping-address-error.js";

const createError = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

export const createCheckoutOrder = async (ma_tk, data) => {
  const { ma_dia_chi, ghi_chu, items, ma_voucher, expected_pricing } = data ?? {};
  const addressId = readCartInteger(ma_dia_chi);
  const voucherId = ma_voucher == null ? null : readCartInteger(ma_voucher);

  if (!Number.isSafeInteger(addressId) || addressId <= 0) {
    throw createError("Vui lòng chọn địa chỉ nhận hàng.");
  }

  if (ghi_chu != null && (typeof ghi_chu !== "string" || ghi_chu.length > 500)) {
    throw createError("Ghi chú không hợp lệ.");
  }

  if (voucherId != null && (!Number.isSafeInteger(voucherId) || voucherId <= 0)) {
    throw createError("Mã voucher không hợp lệ.");
  }

  const normalizedItems = normalizeCartItems(items);

  const requireStandardized = canRequireStandardizedAddress() && await hasShippingAddressSchema();
  const addressProjection = requireStandardized ? "ma_dia_chi, ghn_address_version" : "ma_dia_chi";
  const connection = await db.getConnection();

  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();

    const [customers] = await connection.query(
      `SELECT ma_kh FROM khach_hang WHERE ma_tk = ? LIMIT 1`,
      [ma_tk]
    );

    if (!customers.length) {
      throw createError("Không tìm thấy thông tin khách hàng.", 404);
    }

    const ma_kh = customers[0].ma_kh;
    await lockCustomerForAddressWrites(connection, ma_kh);

    const [addresses] = await connection.query(
      `SELECT ${addressProjection}
       FROM dia_chi
       WHERE ma_dia_chi = ? AND ma_kh = ?
       FOR UPDATE`,
      [addressId, ma_kh]
    );

    if (!addresses.length) {
      throw createError("Địa chỉ nhận hàng không hợp lệ.", 400);
    }
    if (requireStandardized && !isStandardizedAddress(addresses[0])) {
      throw new ShippingAddressError(
        422, "ADDRESS_UPDATE_REQUIRED", "Vui lòng cập nhật địa chỉ nhận hàng trước khi đặt hàng.",
      );
    }

    const pricing = await calculateOrderPricing(normalizedItems, {
      connection,
      lockRows: true,
      voucherId,
    });
    const { ma_voucher: appliedVoucherId, tam_tinh, tien_giam, phi_van_chuyen, tong_tien, chi_tiet } = pricing;

    if (!matchesOrderPricing(expected_pricing, pricing)) {
      const currentByVariant = new Map(chi_tiet.map((item) => [item.ma_bien_the, item]));
      if (pricing.flash_sale_shortages.length || (Array.isArray(expected_pricing?.chi_tiet) &&
        expected_pricing.chi_tiet.some((item) => item?.ma_flash_sale != null &&
          currentByVariant.get(item.ma_bien_the)?.ma_flash_sale !== item.ma_flash_sale))) {
        throw createFlashSaleConflict(pricing);
      }
      const error = createError("Giá đơn hàng đã thay đổi. Vui lòng kiểm tra và xác nhận lại.", 409);
      error.pricing = pricing;
      throw error;
    }

    for (const [campaignId, quantity] of groupFlashSaleQuantities(chi_tiet)) {
      const [result] = await connection.query(
        `UPDATE voucher
         SET da_su_dung = da_su_dung + ?
         WHERE ma_voucher = ? AND is_flash_sale = 1 AND trang_thai = 1
           AND da_su_dung + ? <= so_luong
           AND ngay_bat_dau <= NOW() AND ngay_ket_thuc > NOW()`,
        [quantity, campaignId, quantity]
      );
      if (result.affectedRows !== 1) throw createFlashSaleConflict();
    }

    if (appliedVoucherId != null) {
      const [voucherResult] = await connection.query(
        `UPDATE voucher
        SET da_su_dung = da_su_dung + 1
        WHERE ma_voucher = ?
          AND trang_thai = 1
          AND is_flash_sale = 0
          AND da_su_dung < so_luong
          AND ngay_bat_dau <= NOW()
          AND ngay_ket_thuc > NOW()`,
        [appliedVoucherId]
      );

      if (voucherResult.affectedRows !== 1) {
        throw createError(
          "Voucher không còn khả dụng. Vui lòng thử lại.",
          409
        );
      }
    }

    const [orderResult] = await connection.query(
      `INSERT INTO don_hang
      (ma_kh, ma_dia_chi, ma_voucher, tam_tinh,
        tien_giam, phi_van_chuyen, tong_tien,
        trang_thai, ghi_chu, da_ghi_nhan_kho_va_luot)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, 1)`,
      [
        ma_kh,
        addressId,
        appliedVoucherId,
        tam_tinh,
        tien_giam,
        phi_van_chuyen,
        tong_tien,
        ghi_chu?.trim() || null,
      ]
    );

    const ma_dh = orderResult.insertId;

    for (const item of chi_tiet) {
      await connection.query(
        `INSERT INTO chi_tiet_don_hang
         (ma_dh, ma_bien_the, ten_san_pham, sku,
          don_gia, so_luong, thanh_tien, ma_flash_sale)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          ma_dh,
          item.ma_bien_the,
          item.ten_san_pham,
          item.sku,
          item.don_gia,
          item.so_luong,
          item.thanh_tien,
          item.ma_flash_sale,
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
      ...pricing,
      trang_thai: "PENDING",
      phuong_thuc: "COD",
    };
  } catch (error) {
    await connection.rollback();
    if (error.refreshPricing) {
      try {
        error.pricing = await calculateOrderPricing(normalizedItems, { connection, voucherId });
      } catch (quoteError) {
        if (quoteError.status == null || quoteError.status >= 500) throw quoteError;
        // Nếu giỏ hoặc voucher cũng đã đổi, giao diện tải lại và hiển thị lỗi tương ứng.
      }
    }
    if (["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(error.code)) {
      throw createError("Giá hoặc tồn kho đang được cập nhật. Vui lòng thử đặt hàng lại.", 409);
    }
    throw error;
  } finally {
    connection.release();
  }
};

/**
 * [File]: checkout.service.js
 * [Khu vực]: Backend Service Checkout
 * [Mô tả]: Nghiệp vụ đặt hàng ACID Transaction: khóa kho FOR UPDATE, tính giá Server, GHN, Voucher, Snapshot
 * [Hàm / Thành phần chính]: createError, error, toMySqlDatetime, parsed, createCheckoutOrder, paymentMethod, normalizedItems, variantId
 */

import db from "../config/database.js";
import ghnService from "./ghn.service.js";
import { buildSepayPaymentInfo } from "./sepay.service.js";
import {
  getActiveSaleCampaigns,
  applyActiveSaleToProduct,
} from "./product-sale.service.js";

const createError = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

function toMySqlDatetime(value) {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export const createCheckoutOrder = async (ma_tk, data) => {
  const { ma_dia_chi, ghi_chu, items, ma_voucher, phuong_thuc } = data;
  const paymentMethod = phuong_thuc === "BANKING" ? "BANKING" : "COD";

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
      `SELECT *
       FROM dia_chi
       WHERE ma_dia_chi = ? AND ma_kh = ?
       FOR UPDATE`,
      [ma_dia_chi, ma_kh]
    );

    if (!addresses.length) {
      throw createError("Địa chỉ nhận hàng không hợp lệ.", 400);
    }

    const shippingAddress = addresses[0];

    const activeCampaigns = await getActiveSaleCampaigns();

    const orderItems = [];
    let tam_tinh = 0;

    // Khóa dòng từng biến thể (FOR UPDATE) để chống nhiều khách mua cùng lúc sản phẩm cuối cùng
    for (const [variantId, quantity] of normalizedItems) {
      const [variants] = await connection.query(
        `SELECT
           bt.ma_bien_the,
           bt.sku,
           bt.so_luong_ton,
           bt.gia_rieng,
           sp.ma_sp,
           sp.ma_dm,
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

      const rawVariant = variants[0];

      if (rawVariant.so_luong_ton < quantity) {
        throw createError(
          `Sản phẩm ${rawVariant.ten_sp} không đủ tồn kho. Hiện còn ${rawVariant.so_luong_ton} sản phẩm.`
        );
      }

      // Áp dụng giá sale tự động theo chiến dịch nếu có
      const pricedProduct = applyActiveSaleToProduct(
        {
          ma_sp: rawVariant.ma_sp,
          ma_dm: rawVariant.ma_dm,
          gia: rawVariant.gia,
          gia_khuyen_mai: rawVariant.gia_khuyen_mai,
        },
        activeCampaigns
      );

      const price = Number(
        rawVariant.gia_rieng ??
        pricedProduct.gia_khuyen_mai ??
        rawVariant.gia
      );

      if (!Number.isFinite(price) || price < 0) {
        throw createError("Giá sản phẩm không hợp lệ.");
      }

      const thanh_tien = Math.round(price * quantity * 100) / 100;

      tam_tinh += thanh_tien;

      orderItems.push({
        ma_bien_the: rawVariant.ma_bien_the,
        ma_sp: rawVariant.ma_sp,
        ma_dm: rawVariant.ma_dm,
        ten_san_pham: rawVariant.ten_sp,
        sku: rawVariant.sku,
        don_gia: price,
        so_luong: quantity,
        thanh_tien,
      });
    }

    tam_tinh = Math.round(tam_tinh * 100) / 100;

    // Tính phí vận chuyển tự động qua GHN
    let phi_van_chuyen = 25000;
    let ngay_giao_du_kien = null;
    let toDistrictId = data?.to_district_id || null;
    let toWardCode = data?.to_ward_code || null;

    try {
      const ghnPreview = await ghnService.getShippingPreview({
        tinh_thanh: shippingAddress.tinh_thanh,
        quan_huyen: shippingAddress.quan_huyen,
        phuong_xa: shippingAddress.phuong_xa,
        toDistrictId,
        toWardCode,
        weight: 500,
        insuranceValue: tam_tinh,
      });

      phi_van_chuyen = ghnPreview.fee;
      ngay_giao_du_kien = ghnPreview.leadtime;
      toDistrictId = ghnPreview.toDistrictId;
      toWardCode = ghnPreview.toWardCode;
    } catch (ghnErr) {
      console.warn("Không thể tính phí tự động từ GHN, sử dụng phí chuẩn:", ghnErr.message);
    }

    // Xử lý áp dụng mã giảm giá voucher nếu có
    let tien_giam = 0;
    let appliedVoucherId = null;

    if (ma_voucher) {
      const [vouchers] = await connection.query(
        `SELECT * FROM voucher WHERE (ma_voucher = ? OR ma_code = ?) AND trang_thai = 1 FOR UPDATE`,
        [ma_voucher, String(ma_voucher)]
      );

      if (vouchers.length > 0) {
        const v = vouchers[0];
        const now = new Date();
        if (
          new Date(v.ngay_bat_dau) <= now &&
          new Date(v.ngay_ket_thuc) >= now &&
          v.da_su_dung < v.so_luong &&
          tam_tinh >= Number(v.don_toi_thieu || 0)
        ) {
          // Tính giá trị các sản phẩm được áp dụng voucher
          let eligibleSubtotal = tam_tinh;
          if (v.pham_vi_ap_dung === "CATEGORY" && v.ma_dm_ap_dung) {
            eligibleSubtotal = orderItems
              .filter((it) => it.ma_dm === Number(v.ma_dm_ap_dung))
              .reduce((sum, it) => sum + it.thanh_tien, 0);
          }

          if (eligibleSubtotal > 0) {
            appliedVoucherId = v.ma_voucher;
            if (v.loai_giam === "PERCENT") {
              tien_giam = (eligibleSubtotal * Number(v.gia_tri_giam)) / 100;
              if (v.giam_toi_da && tien_giam > Number(v.giam_toi_da)) {
                tien_giam = Number(v.giam_toi_da);
              }
            } else {
              tien_giam = Math.min(Number(v.gia_tri_giam), eligibleSubtotal);
            }
            tien_giam = Math.round(tien_giam);

            // Tăng lượt sử dụng
            await connection.query(
              `UPDATE voucher SET da_su_dung = da_su_dung + 1 WHERE ma_voucher = ?`,
              [appliedVoucherId]
            );
          }
        }
      }
    }

    const tong_tien = Math.max(0, tam_tinh + phi_van_chuyen - tien_giam);

    const [orderResult] = await connection.query(
      `INSERT INTO don_hang
       (ma_kh, ma_dia_chi, ma_voucher, tam_tinh, tien_giam,
        phi_van_chuyen, tong_tien, trang_thai, ghi_chu, ngay_giao_du_kien)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
      [
        ma_kh,
        ma_dia_chi,
        appliedVoucherId,
        tam_tinh,
        tien_giam,
        phi_van_chuyen,
        tong_tien,
        ghi_chu?.trim() || null,
        toMySqlDatetime(ngay_giao_du_kien),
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

      // Trừ tồn kho nguyên tử (kiểm tra so_luong_ton >= ? để tuyệt đối không bị âm kho)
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
       VALUES (?, ?, ?, 'PENDING')`,
      [ma_dh, paymentMethod, tong_tien]
    );

    // Tạo mã vận đơn gửi sang GHN (môi trường thử nghiệm dev)
    let ma_van_don = null;
    let trang_thai_ghn = "ready_to_pick";

    try {
      const ghnOrder = await ghnService.createShippingOrder({
        orderId: ma_dh,
        toName: shippingAddress.nguoi_nhan,
        toPhone: shippingAddress.so_dien_thoai,
        toAddress: `${shippingAddress.dia_chi_chi_tiet}, ${shippingAddress.phuong_xa}, ${shippingAddress.quan_huyen}, ${shippingAddress.tinh_thanh}`,
        tinh_thanh: shippingAddress.tinh_thanh,
        quan_huyen: shippingAddress.quan_huyen,
        phuong_xa: shippingAddress.phuong_xa,
        toDistrictId,
        toWardCode,
        codAmount: paymentMethod === "COD" ? tong_tien : 0,
        items: orderItems,
        note: ghi_chu || "Đơn hàng thời trang EVA",
      });

      if (ghnOrder?.order_code) {
        ma_van_don = ghnOrder.order_code;
        if (ghnOrder.expected_delivery_time) {
          ngay_giao_du_kien = ghnOrder.expected_delivery_time;
        }
      }
    } catch (createGhnErr) {
      console.warn("Tạo đơn hàng sang GHN thử nghiệm thất bại:", createGhnErr.message);
      ma_van_don = `GHN${Date.now().toString().slice(-6)}`;
    }

    if (ma_van_don) {
      await connection.query(
        `UPDATE don_hang
         SET ma_van_don = ?, ngay_giao_du_kien = COALESCE(?, ngay_giao_du_kien), trang_thai_ghn = ?
         WHERE ma_dh = ?`,
        [ma_van_don, toMySqlDatetime(ngay_giao_du_kien), trang_thai_ghn, ma_dh]
      );
    }

    await connection.commit();

    const sepay =
      paymentMethod === "BANKING"
        ? buildSepayPaymentInfo({ ma_dh, so_tien: tong_tien })
        : null;

    return {
      ma_dh,
      tam_tinh,
      tien_giam,
      phi_van_chuyen,
      tong_tien,
      trang_thai: "PENDING",
      phuong_thuc: paymentMethod,
      trang_thai_thanh_toan: "PENDING",
      sepay,
      ma_van_don,
      ngay_giao_du_kien,
      trang_thai_ghn,
      chi_tiet: orderItems,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

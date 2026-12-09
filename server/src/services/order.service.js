import db from "../config/database.js";
import { serializeOrderId } from "../utils/order-id.js";
import { groupFlashSaleQuantities, lockVoucherRows } from "./product-sale.service.js";
import { assertShipmentAllowsOrderStatus } from "./shipment.service.js";

export const allowedTransitions = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PACKING", "CANCELLED"],
  PACKING: ["SHIPPING", "CANCELLED"],
  SHIPPING: ["COMPLETED", "PACKING"],
  COMPLETED: [],
  CANCELLED: [],
};

function orderError(message, status) {
  return Object.assign(new Error(message), { status });
}

export async function cancelOrder(id, { role, expectedStatus }) {
  if (role !== "ADMIN") {
    throw orderError("Bạn không có quyền hủy đơn hàng.", 403);
  }

  const connection = await db.getConnection();
  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();

    const [[order]] = await connection.query(
      `SELECT trang_thai, ma_voucher, da_ghi_nhan_kho_va_luot
       FROM don_hang WHERE ma_dh = CAST(? AS UNSIGNED) FOR UPDATE`,
      [id]
    );
    if (!order) throw orderError("Không tìm thấy đơn hàng.", 404);

    const currentStatus = order.trang_thai;
    // Yêu cầu lặp lại nhìn thấy CANCELLED sau khi transaction đầu tiên commit.
    if (currentStatus !== "CANCELLED") {
      if (expectedStatus !== undefined && expectedStatus !== currentStatus) {
        throw orderError("Đơn hàng đã được cập nhật bởi thao tác khác. Vui lòng tải lại.", 409);
      }
      if (!allowedTransitions[currentStatus]?.includes("CANCELLED")) {
        throw orderError("Trạng thái hiện tại không cho phép hủy đơn hàng.", 400);
      }
      await assertShipmentAllowsOrderStatus(connection, id, "CANCELLED");
      if (order.da_ghi_nhan_kho_va_luot !== 1) {
        throw orderError("Đơn cũ cần được đối soát tồn kho và lượt khuyến mãi trước khi hủy.", 409);
      }

      const [[payment]] = await connection.query(
        "SELECT phuong_thuc, trang_thai FROM thanh_toan WHERE ma_dh = CAST(? AS UNSIGNED) FOR UPDATE",
        [id]
      );
      if (payment?.phuong_thuc !== "COD" || !["PENDING", "FAILED"].includes(payment.trang_thai)) {
        throw orderError("Đơn hàng cần được đối soát thanh toán trước khi hủy.", 409);
      }

      const [items] = await connection.query(
        `SELECT ma_bien_the, ma_flash_sale, so_luong
         FROM chi_tiet_don_hang WHERE ma_dh = CAST(? AS UNSIGNED) ORDER BY ma_bien_the`,
        [id]
      );
      if (!items.length || items.some(({ so_luong }) => !Number.isSafeInteger(so_luong) || so_luong <= 0)) {
        throw orderError("Chi tiết đơn hàng cần được đối soát trước khi hoàn tồn kho.", 409);
      }

      for (const { ma_bien_the, so_luong } of items) {
        const [result] = await connection.query(
          `UPDATE bien_the_san_pham SET so_luong_ton = so_luong_ton + ?
           WHERE ma_bien_the = ? AND so_luong_ton <= 2147483647 - ?`,
          [so_luong, ma_bien_the, so_luong]
        );
        if (result.affectedRows !== 1) {
          throw orderError("Tồn kho của đơn hàng cần được đối soát trước khi hủy.", 409);
        }
      }

      const flashSales = groupFlashSaleQuantities(items);
      await lockVoucherRows(connection, order.ma_voucher == null
        ? flashSales.keys()
        : [...flashSales.keys(), order.ma_voucher]);
      for (const [campaignId, quantity] of flashSales) {
        await restoreUsage(connection, campaignId, quantity, 1);
      }
      if (order.ma_voucher != null) {
        await restoreUsage(connection, order.ma_voucher, 1, 0);
      }

      if (payment.trang_thai === "PENDING") {
        const [result] = await connection.query(
          "UPDATE thanh_toan SET trang_thai = 'FAILED' WHERE ma_dh = CAST(? AS UNSIGNED) AND trang_thai = 'PENDING'",
          [id]
        );
        if (result.affectedRows !== 1) {
          throw orderError("Thanh toán của đơn hàng đã thay đổi. Vui lòng tải lại.", 409);
        }
      }
      const [result] = await connection.query(
        "UPDATE don_hang SET trang_thai = 'CANCELLED' WHERE ma_dh = CAST(? AS UNSIGNED) AND trang_thai = ?",
        [id, currentStatus]
      );
      if (result.affectedRows !== 1) {
        throw orderError("Đơn hàng đã được cập nhật bởi thao tác khác. Vui lòng tải lại.", 409);
      }
    }

    await connection.commit();
    return {
      ma_dh: serializeOrderId(id),
      trang_thai: "CANCELLED",
      trang_thai_truoc: currentStatus,
      trang_thai_tiep_theo: allowedTransitions.CANCELLED,
    };
  } catch (error) {
    await connection.rollback();
    if (["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(error.code)) {
      throw orderError("Đơn hàng hoặc tồn kho đang được cập nhật. Vui lòng thử hủy lại.", 409);
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function restoreUsage(connection, id, quantity, isFlashSale) {
  const [result] = await connection.query(
    `UPDATE voucher SET da_su_dung = da_su_dung - ?
     WHERE ma_voucher = ? AND is_flash_sale = ? AND da_su_dung >= ?`,
    [quantity, id, isFlashSale, quantity]
  );
  if (result.affectedRows !== 1) {
    throw orderError("Lượt khuyến mãi của đơn hàng cần được đối soát trước khi hủy.", 409);
  }
}

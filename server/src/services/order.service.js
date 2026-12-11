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

  return cancel(id, expectedStatus);
}

export function expireBankingOrder(id, requestId) {
  return cancel(id, undefined, requestId);
}

export const customerCancellationStages = ["PENDING", "CONFIRMED"];

export function cancelCustomerOrder(id, accountId) {
  return cancel(id, undefined, undefined, accountId);
}

async function cancel(id, expectedStatus, requestId, accountId) {
  const connection = await db.getConnection();
  let committing = false;
  let discarded = false;
  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();

    const [[order]] = await connection.query(
      `SELECT trang_thai, CAST(ma_voucher AS CHAR) AS ma_voucher, da_ghi_nhan_kho_va_luot, tong_tien
       FROM don_hang WHERE ma_dh = CAST(? AS UNSIGNED)
       ${accountId === undefined ? "" : "AND EXISTS (SELECT 1 FROM khach_hang kh WHERE kh.ma_kh=don_hang.ma_kh AND kh.ma_tk=CAST(? AS UNSIGNED))"}
       FOR UPDATE`,
      accountId === undefined ? [id] : [id, accountId]
    );
    if (!order) throw orderError("Không tìm thấy đơn hàng.", 404);

    const currentStatus = order.trang_thai;
    if (requestId && currentStatus === "CANCELLED") {
      const [[stillOpen]] = await connection.execute(`SELECT 1 FROM yeu_cau_thanh_toan
        WHERE ma_yeu_cau=CAST(? AS UNSIGNED) AND trang_thai='OPEN'`, [requestId]);
      if (stillOpen) throw orderError("Đơn hủy còn yêu cầu thanh toán mở.", 409);
      await connection.rollback();
      return null;
    }
    // Yêu cầu lặp lại nhìn thấy CANCELLED sau khi transaction đầu tiên commit.
    if (currentStatus !== "CANCELLED") {
      if (accountId !== undefined && !customerCancellationStages.includes(currentStatus)) {
        throw orderError("Đơn hàng đã qua giai đoạn tự hủy. Vui lòng liên hệ EVA.", 409);
      }
      if (expectedStatus !== undefined && expectedStatus !== currentStatus) {
        throw orderError("Đơn hàng đã được cập nhật bởi thao tác khác. Vui lòng tải lại.", 409);
      }
      if (!allowedTransitions[currentStatus]?.includes("CANCELLED")) {
        throw orderError("Trạng thái hiện tại không cho phép hủy đơn hàng.", 400);
      }
      await assertShipmentAllowsOrderStatus(connection, id, "CANCELLED", { allowMissingSchema: accountId === undefined });
      if (order.da_ghi_nhan_kho_va_luot !== 1) {
        throw orderError("Đơn cũ cần được đối soát tồn kho và lượt khuyến mãi trước khi hủy.", 409);
      }

      const [[payment]] = await connection.query(
        "SELECT CAST(ma_thanh_toan AS CHAR) AS paymentId, phuong_thuc, trang_thai, so_tien FROM thanh_toan WHERE ma_dh = CAST(? AS UNSIGNED) FOR UPDATE",
        [id]
      );
      // Migration 010 only records ADMIN_CANCEL for manual BANKING closure.
      if (accountId !== undefined && payment?.phuong_thuc !== "COD") {
        throw orderError("Vui lòng liên hệ EVA để xử lý hủy đơn thanh toán trực tuyến.", 409);
      }
      if (payment?.phuong_thuc === "BANKING") {
        const [[intent]] = await connection.execute(`SELECT CAST(ma_yeu_cau AS CHAR) AS id, trang_thai, tien_vnd,
          (het_han_luc <= UTC_TIMESTAMP(6) AND thu_lai_sau <= UTC_TIMESTAMP(6)) AS due FROM yeu_cau_thanh_toan
          WHERE ma_thanh_toan=CAST(? AS UNSIGNED) FOR UPDATE`, [payment.paymentId]).catch(error => {
          if (error.code === "ER_NO_SUCH_TABLE") throw orderError("Đơn chuyển khoản cần đối soát trước khi hủy.", 409);
          throw error;
        });
        if (requestId && intent?.id === requestId && (intent.trang_thai === "SETTLED" || !intent.due)) {
          await connection.rollback();
          return null;
        }
        if (!requestId && payment.trang_thai === "PAID") {
          throw orderError("Đơn chuyển khoản đã thanh toán. Hãy đối soát trước khi xử lý hủy.", 409);
        }
        if (currentStatus !== "PENDING" || payment.trang_thai !== "PENDING" || intent?.trang_thai !== "OPEN"
          || (requestId && intent.id !== requestId) || intent.tien_vnd !== payment.so_tien || intent.tien_vnd !== order.tong_tien) {
          throw orderError("Đơn chuyển khoản cần đối soát trước khi hủy.", 409);
        }
        const [[ledger]] = await connection.execute(`SELECT
          COALESCE(MAX(ket_qua='APPLIED'),0) AS applied,
          COALESCE(MAX(ket_qua='REVIEW' AND chieu='IN'),0) AS review
          FROM giao_dich_sepay WHERE ma_yeu_cau=CAST(? AS UNSIGNED)`, [intent.id]);
        if (ledger.applied || (!requestId && ledger.review)) {
          throw orderError("Đơn có giao dịch cần đối soát trước khi hủy.", 409);
        }
        const [closed] = await connection.execute(`UPDATE yeu_cau_thanh_toan
          SET trang_thai=?, ly_do_dong=?, dong_luc=UTC_TIMESTAMP(6), cap_nhat_luc=UTC_TIMESTAMP(6)
          WHERE ma_yeu_cau=CAST(? AS UNSIGNED) AND trang_thai='OPEN'`,
        [requestId ? "EXPIRED" : "CANCELLED", requestId ? (ledger.review ? "EXPIRED_WITH_REVIEW" : "EXPIRED") : "ADMIN_CANCEL", intent.id]);
        if (closed.affectedRows !== 1) throw orderError("Yêu cầu thanh toán đã thay đổi.", 409);
      } else if (requestId || payment?.phuong_thuc !== "COD" || !["PENDING", "FAILED"].includes(payment.trang_thai)) {
        throw orderError("Đơn hàng cần được đối soát thanh toán trước khi hủy.", 409);
      }

      const [items] = await connection.query(
        `SELECT CAST(ma_bien_the AS CHAR) AS ma_bien_the, CAST(ma_flash_sale AS CHAR) AS ma_flash_sale, so_luong
         FROM chi_tiet_don_hang ct WHERE ma_dh = CAST(? AS UNSIGNED) ORDER BY ct.ma_bien_the`,
        [id]
      );
      if (!items.length || items.some(({ so_luong }) => !Number.isSafeInteger(so_luong) || so_luong <= 0)) {
        throw orderError("Chi tiết đơn hàng cần được đối soát trước khi hoàn tồn kho.", 409);
      }

      for (const { ma_bien_the, so_luong } of items) {
        const [result] = await connection.query(
          `UPDATE bien_the_san_pham SET so_luong_ton = so_luong_ton + ?
           WHERE ma_bien_the = CAST(? AS UNSIGNED) AND so_luong_ton <= 2147483647 - ?`,
          [so_luong, ma_bien_the, so_luong]
        );
        if (result.affectedRows !== 1) {
          throw orderError("Tồn kho của đơn hàng cần được đối soát trước khi hủy.", 409);
        }
      }

      const flashSales = groupFlashSaleQuantities(items);
      await lockVoucherRows(connection, order.ma_voucher == null
        ? flashSales.keys()
        : [...flashSales.keys(), order.ma_voucher], true);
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

    committing = true;
    await connection.commit();
    committing = false;
    return {
      ma_dh: serializeOrderId(id),
      trang_thai: "CANCELLED",
      trang_thai_truoc: currentStatus,
      trang_thai_tiep_theo: allowedTransitions.CANCELLED,
    };
  } catch (error) {
    if (committing) {
      discarded = true;
      connection.destroy();
      throw Object.assign(orderError("Chưa xác định được kết quả hủy đơn. Vui lòng tải lại.", 503), { code: "CANCEL_COMMIT_UNKNOWN" });
    }
    try { await connection.rollback(); }
    catch { discarded = true; connection.destroy(); throw error; }
    if (!requestId && ["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(error.code)) {
      throw orderError("Đơn hàng hoặc tồn kho đang được cập nhật. Vui lòng thử hủy lại.", 409);
    }
    throw error;
  } finally {
    if (!discarded) connection.release();
  }
}

async function restoreUsage(connection, id, quantity, isFlashSale) {
  const [result] = await connection.query(
    `UPDATE voucher SET da_su_dung = da_su_dung - ?
     WHERE ma_voucher = CAST(? AS UNSIGNED) AND is_flash_sale = ? AND da_su_dung >= ?`,
    [quantity, id, isFlashSale, quantity]
  );
  if (result.affectedRows !== 1) {
    throw orderError("Lượt khuyến mãi của đơn hàng cần được đối soát trước khi hủy.", 409);
  }
}

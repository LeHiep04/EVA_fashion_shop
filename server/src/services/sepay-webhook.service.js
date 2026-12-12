import db from "../config/database.js";
import { bankingAmount } from "../utils/banking-money.js";
import { ShipmentError } from "../utils/shipment-error.js";
import { assertShipmentAllowsOrderStatus } from "./shipment.service.js";
import { duplicateOn } from "./payment-request.service.js";

const sourceFilter = "provider='SEPAY' AND ma_merchant=? AND moi_truong=? AND webhook_id=CAST(? AS UNSIGNED)";

export async function recordSepayTransaction(profile, transaction) {
  const connection = await db.getConnection();
  let discarded = false;
  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();
    let inserted;
    try {
      inserted = await processReceipt(connection, profile, transaction);
    } catch (error) {
      if (!duplicateOn(error, "uq_gds_webhook")) throw error;
    }
    if (!inserted) {
      await connection.rollback();
      await recordDelivery(connection, profile, transaction);
      return;
    }
    try {
      await connection.commit();
    } catch (error) {
      discarded = true;
      connection.destroy();
      throw error;
    }
  } catch (error) {
    if (!discarded) {
      try { await connection.rollback(); }
      catch { discarded = true; connection.destroy(); }
    }
    throw error;
  } finally {
    if (!discarded) connection.release();
  }
}

async function recordDelivery(connection, profile, tx) {
  // Autocommit statement. Preserve the original evidence and result even if the ID is reused.
  const [result] = await connection.execute(`UPDATE giao_dich_sepay SET
    so_lan_nhan=LEAST(so_lan_nhan+1,4294967295), nhan_cuoi_luc=GREATEST(nhan_cuoi_luc,UTC_TIMESTAMP(6)),
    xung_dot_cuoi_luc=IF(dau_vet_bang_chung<>?,GREATEST(nhan_luc,UTC_TIMESTAMP(6)),xung_dot_cuoi_luc),
    dau_vet_xung_dot=IF(dau_vet_bang_chung<>?,?,dau_vet_xung_dot)
    WHERE ${sourceFilter}`, [tx.digest, tx.digest, tx.digest, profile.merchant, profile.environment, tx.id]);
  if (!result.affectedRows) throw new Error("Webhook receipt was not found");
}

async function processReceipt(connection, profile, tx) {
  const [[existing]] = await connection.execute(`SELECT 1 FROM giao_dich_sepay WHERE ${sourceFilter}`,
    [profile.merchant, profile.environment, tx.id]);
  if (existing) return false;
  const [[clock]] = await connection.query("SELECT DATE_FORMAT(UTC_TIMESTAMP(6),'%Y-%m-%d %H:%i:%s.%f') AS received");
  const receiver = tx.gateway.toUpperCase() === (profile.gateway ?? profile.bank).toUpperCase() && tx.account === profile.account
    && (!tx.subAccount || tx.subAccount === profile.account || profile.memoPrefix === "TKP" + tx.subAccount);
  const memoMatchesProfile = !profile.memoPrefix || tx.memoTokens.includes(profile.memoPrefix);
  const { intent, reason } = await classify(connection, profile, tx, receiver, clock.received, memoMatchesProfile);
  const applied = !reason;
  // A memo-only code is searchable in the ledger and supplies no settlement evidence.
  const ledgerCode = tx.transferCode ?? (reason === "CODE_MEMO_MISMATCH" && memoMatchesProfile ? tx.reviewMemoCode : null);
  await connection.execute(`INSERT INTO giao_dich_sepay
    (ma_yeu_cau, provider, ma_merchant, moi_truong, pham_vi_nhan, webhook_id, nguon, chieu, tien_vnd,
     ma_ngan_hang, ma_tham_chieu, ma_chuyen_khoan, tom_tat_noi_dung, dau_vet_bang_chung, giao_dich_luc,
     nhan_luc, xu_ly_luc, ket_qua, ma_ly_do, nhan_cuoi_luc)
    VALUES (CAST(? AS UNSIGNED),'SEPAY',?,?,?,CAST(? AS UNSIGNED),'WEBHOOK',?,?,?,?,?,?,?,?,
      ?,GREATEST(?,UTC_TIMESTAMP(6)),?,?,?)`, [
    intent?.id ?? null, profile.merchant, profile.environment, receiver ? profile.version : null, tx.id,
    tx.direction, tx.amount, tx.gateway, tx.reference, ledgerCode, tx.transferCode, tx.digest, tx.bankTime,
    clock.received, clock.received, applied ? "APPLIED" : reason === "OUTBOUND" ? "IGNORED" : "REVIEW", reason, clock.received,
  ]);
  if (!applied) return true;
  const [[{ id }]] = await connection.query("SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id");
  const [payment] = await connection.execute(`UPDATE thanh_toan SET trang_thai='PAID', ma_giao_dich=?, thoi_gian=?
    WHERE ma_thanh_toan=CAST(? AS UNSIGNED) AND trang_thai='PENDING'`, [`SEPAY-${profile.environment}-${id}`, tx.bankTime, intent.paymentId]);
  const [request] = await connection.execute(`UPDATE yeu_cau_thanh_toan SET trang_thai='SETTLED', ly_do_dong='PAID',
    thanh_toan_luc=UTC_TIMESTAMP(6), dong_luc=UTC_TIMESTAMP(6), cap_nhat_luc=UTC_TIMESTAMP(6)
    WHERE ma_yeu_cau=CAST(? AS UNSIGNED) AND trang_thai='OPEN'`, [intent.id]);
  if (payment.affectedRows !== 1 || request.affectedRows !== 1) throw new Error("Settlement state changed");
  return true;
}

async function classify(connection, profile, tx, receiver, received, memoMatchesProfile) {
  if (tx.direction === "OUT") return { reason: "OUTBOUND" };
  if (!receiver) return { reason: "RECEIVER_MISMATCH" };
  if (!tx.transferCode) return { reason: tx.ambiguousCode ? "CODE_MEMO_MISMATCH" : "CODE_MISSING" };
  if (!memoMatchesProfile) return { reason: "CODE_MEMO_MISMATCH" };
  const [[candidate]] = await connection.execute(`SELECT CAST(tt.ma_dh AS CHAR) AS orderId,
    CAST(y.ma_yeu_cau AS CHAR) AS id, CAST(y.ma_thanh_toan AS CHAR) AS paymentId
    FROM yeu_cau_thanh_toan y JOIN thanh_toan tt ON tt.ma_thanh_toan=y.ma_thanh_toan
    WHERE y.ma_chuyen_khoan=? AND y.provider='SEPAY' AND y.ma_merchant=? AND y.moi_truong=?`,
  [tx.transferCode, profile.merchant, profile.environment]);
  if (!candidate) return { reason: "ORDER_NOT_FOUND" };
  const [[order]] = await connection.execute("SELECT trang_thai, tong_tien FROM don_hang WHERE ma_dh=CAST(? AS UNSIGNED) FOR UPDATE", [candidate.orderId]);
  let shipmentBlocked = false;
  if (order?.trang_thai === "PENDING") {
    try { await assertShipmentAllowsOrderStatus(connection, candidate.orderId, "CONFIRMED"); }
    catch (error) {
      if (!(error instanceof ShipmentError) || error.status !== 409) throw error;
      shipmentBlocked = true;
    }
  }
  const [[payment]] = await connection.execute(`SELECT phuong_thuc, trang_thai, so_tien FROM thanh_toan
    WHERE ma_thanh_toan=CAST(? AS UNSIGNED) AND ma_dh=CAST(? AS UNSIGNED) FOR UPDATE`, [candidate.paymentId, candidate.orderId]);
  const [[intent]] = await connection.execute(`SELECT pham_vi_nhan, trang_thai, tien_vnd,
    CAST(? AS DATETIME) >= tao_luc AND CAST(? AS DATETIME) + INTERVAL 1 SECOND <= het_han_luc AS eligible,
    CAST(? AS DATETIME) + INTERVAL 1 SECOND <= tao_luc OR CAST(? AS DATETIME) >= het_han_luc AS outside_window
    FROM yeu_cau_thanh_toan WHERE ma_yeu_cau=CAST(? AS UNSIGNED) AND ma_thanh_toan=CAST(? AS UNSIGNED) FOR UPDATE`,
  [tx.bankTime, tx.bankTime, tx.bankTime, tx.bankTime, candidate.id, candidate.paymentId]);
  if (!intent || !payment || !order) return { reason: "ORDER_NOT_FOUND" };
  if (intent.pham_vi_nhan !== profile.version) return { reason: "RECEIVER_PROFILE_MISMATCH" };
  const review = reason => ({ intent: candidate, reason });
  if (payment.trang_thai === "PAID" || intent.trang_thai === "SETTLED") return review("ALREADY_SETTLED");
  if (order.trang_thai !== "PENDING" || payment.trang_thai !== "PENDING" || intent.trang_thai !== "OPEN") return review("ORDER_CLOSED");
  if (shipmentBlocked || payment.phuong_thuc !== "BANKING" || payment.so_tien !== intent.tien_vnd || order.tong_tien !== intent.tien_vnd) return review("ORDER_INCONSISTENT");
  if (BigInt(tx.amount) !== BigInt(bankingAmount(intent.tien_vnd))) {
    return review(BigInt(tx.amount) < BigInt(bankingAmount(intent.tien_vnd)) ? "AMOUNT_UNDER" : "AMOUNT_OVER");
  }
  if (intent.outside_window) return review("PAYMENT_OUTSIDE_WINDOW");
  if (!intent.eligible || tx.bankTime > received) return review("PAYMENT_TIME_UNCERTAIN");
  return { intent: candidate, reason: null };
}

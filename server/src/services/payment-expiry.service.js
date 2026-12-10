import db from "../config/database.js";
import { readSepayProfile } from "../config/sepay.js";
import { expireBankingOrder } from "./order.service.js";

const temporaryErrors = new Set(["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT", "CANCEL_COMMIT_UNKNOWN", "PROTOCOL_CONNECTION_LOST"]);

export async function expirePaymentBatch({ limit = 50, isStopping = () => false } = {}) {
  if (process.env.SEPAY_EXPIRY_ENABLED !== "true") return { scanned: 0, expired: 0 };
  const profile = readSepayProfile();
  if (!profile) throw new Error("SEPAY_EXPIRY_PROFILE_UNAVAILABLE");
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new RangeError("Invalid expiry batch size");
  const [rows] = await db.execute(`SELECT CAST(y.ma_yeu_cau AS CHAR) AS id, CAST(tt.ma_dh AS CHAR) AS orderId,
      y.so_lan_loi AS failures, DATE_FORMAT(y.thu_lai_sau,'%Y-%m-%d %H:%i:%s.%f') AS retryAt
    FROM yeu_cau_thanh_toan y JOIN thanh_toan tt ON tt.ma_thanh_toan=y.ma_thanh_toan
    WHERE y.provider='SEPAY' AND y.moi_truong=? AND y.ma_merchant=? AND y.trang_thai='OPEN'
      AND y.het_han_luc<=UTC_TIMESTAMP(6) AND y.thu_lai_sau<=UTC_TIMESTAMP(6)
    ORDER BY y.thu_lai_sau,y.het_han_luc,y.ma_yeu_cau LIMIT ?`, [profile.environment, profile.merchant, limit]);
  let expired = 0;
  for (const row of rows) {
    if (isStopping()) break;
    try {
      if (await expireBankingOrder(row.orderId, row.id)) expired++;
    } catch (error) {
      // Inspect durable state instead of guessing what an unacknowledged COMMIT did.
      const temporary = temporaryErrors.has(error.code);
      const pause = temporary ? Math.min(900, 30 * 2 ** Math.min(row.failures, 5)) : 900;
      const [result] = await db.execute(`UPDATE yeu_cau_thanh_toan SET thu_lai_sau=UTC_TIMESTAMP(6)+INTERVAL ? SECOND,
        so_lan_loi=LEAST(65535,so_lan_loi+1), ma_loi_cuoi=?, cap_nhat_luc=UTC_TIMESTAMP(6)
        WHERE ma_yeu_cau=CAST(? AS UNSIGNED) AND trang_thai='OPEN' AND thu_lai_sau=?`,
      [pause, temporary ? error.code : "EXPIRY_REVIEW_REQUIRED", row.id, row.retryAt]);
      if (result.affectedRows) console.warn("SePay expiry deferred", { requestId: row.id, temporary });
    }
  }
  return { scanned: rows.length, expired };
}

export function startPaymentExpiryWorker() {
  if (process.env.SEPAY_EXPIRY_ENABLED !== "true") return async () => {};
  let stopped = false;
  let timer;
  let running;
  const tick = () => {
    if (stopped) return;
    running = expirePaymentBatch({ isStopping: () => stopped })
      .catch(() => console.error("SePay expiry batch failed"))
      .finally(() => {
        if (!stopped) timer = setTimeout(tick, 30000);
      });
  };
  tick();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}

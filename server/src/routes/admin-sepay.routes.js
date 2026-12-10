import express from "express";
import db from "../config/database.js";
import { readSepayProfile } from "../config/sepay.js";
import { authenticateToken, authorizeRoles } from "../middlewares/auth.middleware.js";
import { readOrderId } from "../utils/order-id.js";
import { ShippingAddressError } from "../utils/shipping-address-error.js";

const router = express.Router();
router.use((_req, res, next) => { res.set("Cache-Control", "no-store").vary("Authorization"); next(); });
router.use(authenticateToken, authorizeRoles("ADMIN"));
const bad = (code = "FILTER_INVALID") => new ShippingAddressError(400, code, "Bộ lọc giao dịch không hợp lệ.");
const review = "(g.ket_qua='REVIEW' OR g.xung_dot_cuoi_luc IS NOT NULL)";
const join = `FROM giao_dich_sepay g LEFT JOIN yeu_cau_thanh_toan y ON y.ma_yeu_cau=g.ma_yeu_cau
  LEFT JOIN thanh_toan tt ON tt.ma_thanh_toan=y.ma_thanh_toan`;
const columns = `CAST(g.ma_giao_dich_sepay AS CHAR) AS ledger_id, g.nguon AS source, g.chieu AS direction,
  g.ket_qua AS outcome, g.ma_ly_do AS reason, ${review} AS needs_review,
  CAST(g.tien_vnd AS CHAR) AS amount_vnd, CAST(y.tien_vnd AS CHAR) AS expected_amount_vnd,
  CAST(y.ma_yeu_cau AS CHAR) AS request_id, CAST(tt.ma_dh AS CHAR) AS candidate_order_id,
  g.ma_chuyen_khoan AS transfer_code, CASE WHEN g.ma_tham_chieu IS NOT NULL
    THEN CONCAT('***',IF(CHAR_LENGTH(g.ma_tham_chieu)>4,RIGHT(g.ma_tham_chieu,4),'')) END AS reference_mask,
  DATE_FORMAT(g.nhan_luc,'%Y-%m-%dT%H:%i:%s.%fZ') AS received_at,
  DATE_FORMAT(g.giao_dich_luc,'%Y-%m-%dT%H:%i:%sZ') AS transaction_at`;
const datetime = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/;
function validDate(value) {
  if (typeof value !== "string" || !datetime.test(value) || value.slice(0, 4) < "1000") return false;
  const time = new Date(value);
  return Number.isFinite(time.getTime()) && time.toISOString().slice(0, 19) === value.slice(0, 19);
}
function sqlDate(value) {
  return value.slice(0, -1).replace("T", " ");
}
function scope() {
  const profile = readSepayProfile();
  if (!profile) throw new ShippingAddressError(503, "RECONCILIATION_DISABLED", "Đối soát chưa được cấu hình.");
  return [profile.environment, profile.merchant];
}
const scopeSql = "g.provider='SEPAY' AND g.moi_truong=? AND g.ma_merchant=?";

function filters(query) {
  const allowed = ["from", "to", "reason", "source", "outcome", "order_id", "q", "limit", "cursor"];
  if (Object.entries(query).some(([key, value]) => !allowed.includes(key) || typeof value !== "string")) throw bad();
  const from = query.from ?? new Date(Date.now() - 7 * 86400000).toISOString();
  const to = query.to ?? new Date().toISOString();
  if (!validDate(from) || !validDate(to) || !(Date.parse(to) > Date.parse(from))
    || Date.parse(to) - Date.parse(from) > 31 * 86400000) throw bad();
  const limit = Number(query.limit ?? 50);
  if (!/^[1-9]\d{0,2}$/.test(query.limit ?? "50") || limit > 100) throw bad();
  const clauses = [scopeSql, "g.nhan_luc>=?", "g.nhan_luc<=?"];
  const args = [...scope(), sqlDate(from), sqlDate(to)];
  for (const [key, column, options] of [
    ["source", "g.nguon", ["WEBHOOK", "API_V2"]], ["outcome", "g.ket_qua", ["APPLIED", "REVIEW", "IGNORED"]],
  ]) {
    if (query[key] === undefined) continue;
    if (!options.includes(query[key])) throw bad();
    clauses.push(column + "=?"); args.push(query[key]);
  }
  if (query.reason !== undefined) {
    if (!/^[A-Z_]{1,48}$/.test(query.reason)) throw bad();
    clauses.push("g.ma_ly_do=?"); args.push(query.reason);
  }
  if (query.order_id !== undefined) {
    if (!readOrderId(query.order_id)) throw bad();
    clauses.push("tt.ma_dh=CAST(? AS UNSIGNED)"); args.push(query.order_id);
  }
  if (query.q !== undefined) {
    if (!/^[A-Za-z0-9_.:/-]{1,150}$/.test(query.q)) throw bad();
    clauses.push("(g.ma_tham_chieu=? OR g.ma_chuyen_khoan=?)"); args.push(query.q, query.q);
  }
  return { clauses, args, limit };
}

function list(onlyReview) {
  return async (req, res, next) => {
    try {
      const { clauses, args, limit } = filters(req.query);
      if (onlyReview) clauses.push(review);
      const [[summary]] = await db.execute(`SELECT CAST(COUNT(CASE WHEN ${review} THEN 1 END) AS CHAR) AS review_count,
        CAST(COALESCE(SUM(CASE WHEN g.nguon='WEBHOOK' AND g.chieu='IN' AND g.pham_vi_nhan IS NOT NULL AND g.ket_qua='REVIEW'
          THEN g.tien_vnd ELSE 0 END),0) AS CHAR) AS review_in_vnd ${join} WHERE ${clauses.join(" AND ")}`, args);
      if (req.query.cursor !== undefined) {
        const raw = req.query.cursor;
        if (!/^[A-Za-z0-9_-]{1,100}$/.test(raw)) throw bad("CURSOR_INVALID");
        const [date, id, ...extra] = Buffer.from(raw, "base64url").toString().split("|");
        if (!validDate(date) || !readOrderId(id) || extra.length) throw bad("CURSOR_INVALID");
        clauses.push("(g.nhan_luc<? OR (g.nhan_luc=? AND g.ma_giao_dich_sepay<CAST(? AS UNSIGNED)))");
        args.push(sqlDate(date), sqlDate(date), id);
      }
      const [rows] = await db.execute(`SELECT ${columns} ${join} WHERE ${clauses.join(" AND ")}
        ORDER BY g.nhan_luc DESC,g.ma_giao_dich_sepay DESC LIMIT ?`, [...args, limit + 1]);
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      const next_cursor = rows.length > limit ? Buffer.from(last.received_at + "|" + last.ledger_id).toString("base64url") : null;
      res.json({ success: true, data: { items, next_cursor, summary } });
    } catch (error) { next(error); }
  };
}

router.get("/transactions", list(false));
router.get("/review", list(true));
router.get("/transactions/:id", async (req, res, next) => {
  try {
    if (!readOrderId(req.params.id)) throw bad("INVALID_TRANSACTION_ID");
    const [[data]] = await db.execute(`SELECT ${columns} ${join}
      WHERE ${scopeSql} AND g.ma_giao_dich_sepay=CAST(? AS UNSIGNED)`, [...scope(), req.params.id]);
    if (!data) throw new ShippingAddressError(404, "TRANSACTION_NOT_FOUND", "Không tìm thấy giao dịch.");
    res.json({ success: true, data });
  } catch (error) { next(error); }
});
export default router;

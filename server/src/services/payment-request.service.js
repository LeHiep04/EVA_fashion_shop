import { randomBytes } from "node:crypto";
import db from "../config/database.js";
import { bankingSettlementJoin, bankingSettlementProof } from "./order-payment.service.js";
import { bankingUnavailable, readSepayProfile } from "../config/sepay.js";
import { bankingAmount } from "../utils/banking-money.js";
import { readOrderId } from "../utils/order-id.js";
import { ShippingAddressError } from "../utils/shipping-address-error.js";

const expectedIndexes = new Map([
  ["yeu_cau_thanh_toan.uq_yctt_payment", "ma_thanh_toan"],
  ["yeu_cau_thanh_toan.uq_yctt_checkout_key", "khoa_dat_hang"],
  ["yeu_cau_thanh_toan.uq_yctt_transfer_code", "ma_chuyen_khoan"],
  ["giao_dich_sepay.uq_gds_webhook", "provider,ma_merchant,moi_truong,webhook_id"],
  ["giao_dich_sepay.uq_gds_api_v2", "provider,ma_merchant,moi_truong,api_v2_id"],
  ["giao_dich_sepay.uq_gds_applied_intent", "ma_yeu_cau_da_ap"],
]);

const expectedColumns = new Map([
  ["yeu_cau_thanh_toan.ma_yeu_cau", "bigint unsigned:not-null"],
  ["yeu_cau_thanh_toan.ma_thanh_toan", "bigint unsigned:not-null"],
  ["yeu_cau_thanh_toan.khoa_dat_hang", "binary(16):not-null"],
  ["yeu_cau_thanh_toan.dau_vet_yeu_cau", "binary(32):not-null"],
  ["yeu_cau_thanh_toan.ma_chuyen_khoan", "char(23):not-null"],
  ["yeu_cau_thanh_toan.tien_vnd", "decimal(15,2):not-null"],
  ["yeu_cau_thanh_toan.het_han_luc", "datetime(6):not-null"],
  ["giao_dich_sepay.ma_yeu_cau", "bigint unsigned:nullable"],
  ["giao_dich_sepay.webhook_id", "bigint unsigned:nullable"],
  ["giao_dich_sepay.api_v2_id", "binary(16):nullable"],
  ["giao_dich_sepay.tien_vnd", "decimal(22,2):not-null"],
]);

export async function hasPaymentRequestSchema() {
  const [rows] = await db.query(`SELECT TABLE_NAME, INDEX_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
    FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND NON_UNIQUE = 0 AND SUB_PART IS NULL
      AND ((TABLE_NAME = 'yeu_cau_thanh_toan' AND INDEX_NAME IN ('uq_yctt_payment','uq_yctt_checkout_key','uq_yctt_transfer_code'))
        OR (TABLE_NAME = 'giao_dich_sepay' AND INDEX_NAME IN ('uq_gds_webhook','uq_gds_api_v2','uq_gds_applied_intent')))
    GROUP BY TABLE_NAME, INDEX_NAME`);
  if (rows.length !== expectedIndexes.size || !rows.every(row => expectedIndexes.get(`${row.TABLE_NAME}.${row.INDEX_NAME}`) === row.cols)) return false;
  const [columns] = await db.query(`SELECT c.TABLE_NAME, c.COLUMN_NAME, c.COLUMN_TYPE, c.IS_NULLABLE
    FROM information_schema.COLUMNS c JOIN information_schema.TABLES t
      ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.ENGINE = 'InnoDB'
    WHERE c.TABLE_SCHEMA = DATABASE() AND c.TABLE_NAME IN ('yeu_cau_thanh_toan','giao_dich_sepay')`);
  const types = new Map(columns.map(row => [`${row.TABLE_NAME}.${row.COLUMN_NAME}`,
    `${row.COLUMN_TYPE}:${row.IS_NULLABLE === "YES" ? "nullable" : "not-null"}`]));
  return [...expectedColumns].every(([column, type]) => types.get(column) === type);
}

export async function requirePaymentRequestSchema() {
  if (!await hasPaymentRequestSchema()) throw bankingUnavailable();
}

const idempotencyConflict = () => new ShippingAddressError(409, "CHECKOUT_IDEMPOTENCY_CONFLICT", "Mã yêu cầu đặt hàng đã được sử dụng.");
export const duplicateOn = (error, index) => error.code === "ER_DUP_ENTRY"
  && (error.sqlMessage?.endsWith("." + index + "'") || error.sqlMessage?.endsWith("'" + index + "'"));

const paymentJoin = `FROM yeu_cau_thanh_toan y
  JOIN thanh_toan tt ON tt.ma_thanh_toan = y.ma_thanh_toan AND tt.phuong_thuc = 'BANKING'
  JOIN don_hang dh ON dh.ma_dh = tt.ma_dh`;
const paymentFields = `CAST(dh.ma_dh AS CHAR) AS order_id, CAST(y.ma_yeu_cau AS CHAR) AS request_id,
  dh.trang_thai AS order_status, tt.trang_thai AS payment_status, y.trang_thai AS request_status,
  DATE_FORMAT(y.het_han_luc, '%Y-%m-%dT%H:%i:%s.%fZ') AS expires_at`;

export async function findBankingCheckout(connection, customerId, input, replayed = true) {
  const [[row]] = await connection.execute(`SELECT ${paymentFields}, y.dau_vet_yeu_cau, CAST(dh.ma_kh AS CHAR) AS owner,
      CAST(dh.ma_voucher AS CHAR) AS ma_voucher, dh.tam_tinh, dh.tien_giam, dh.phi_van_chuyen, dh.tong_tien,
      JSON_UNQUOTE(JSON_EXTRACT(dh.shipping_quote_snapshot, '$.quote_id')) AS shipping_quote_id,
      JSON_UNQUOTE(JSON_EXTRACT(dh.shipping_quote_snapshot, '$.estimated_delivery_at')) AS estimated_delivery_at
    ${paymentJoin} WHERE y.khoa_dat_hang = ? AND dh.ma_kh = CAST(? AS UNSIGNED)`, [input.key, customerId]);
  if (!row) return null;
  if (input.fingerprint && !row.dau_vet_yeu_cau.equals(input.fingerprint)) throw idempotencyConflict();

  const [chi_tiet] = await connection.execute(`SELECT CAST(ma_bien_the AS CHAR) AS ma_bien_the, ten_san_pham, sku,
    don_gia, so_luong, thanh_tien, CAST(ma_flash_sale AS CHAR) AS ma_flash_sale
    FROM chi_tiet_don_hang ct WHERE ma_dh = CAST(? AS UNSIGNED) ORDER BY ct.ma_bien_the`, [row.order_id]);
  const path = `/api/payment/orders/${row.order_id}`;
  return {
    ma_dh: row.order_id, ma_voucher: row.ma_voucher, tam_tinh: row.tam_tinh, tien_giam: row.tien_giam,
    phi_van_chuyen: row.phi_van_chuyen, tong_tien: row.tong_tien, chi_tiet, trang_thai: row.order_status,
    phuong_thuc: "BANKING", shipping_quote_id: row.shipping_quote_id, estimated_delivery_at: row.estimated_delivery_at,
    payment: {
      order_id: row.order_id, request_id: row.request_id, method: "BANKING", request_status: row.request_status,
      payment_status: row.payment_status, expires_at: row.expires_at, request_url: `${path}/request`, status_url: `${path}/status`, replayed,
    },
  };
}

export async function createPaymentRequest(connection, { orderId, profile, input }) {
  const [[payment]] = await connection.execute(`SELECT CAST(tt.ma_thanh_toan AS CHAR) AS id, tt.so_tien, dh.tong_tien
    FROM thanh_toan tt JOIN don_hang dh ON dh.ma_dh = tt.ma_dh WHERE tt.ma_dh = CAST(? AS UNSIGNED)
      AND tt.phuong_thuc = 'BANKING' AND tt.trang_thai = 'PENDING' AND dh.trang_thai = 'PENDING'`, [orderId]);
  if (!payment || payment.so_tien !== payment.tong_tien) throw bankingUnavailable();
  const amount = bankingAmount(payment.so_tien);

  for (let attempt = 0; attempt < 3; attempt++) {
    const transferCode = "EVA" + randomBytes(10).toString("hex").toUpperCase();
    try {
      // UTC_TIMESTAMP(6) is stable within this statement, including the deadline expression.
      await connection.execute(`INSERT INTO yeu_cau_thanh_toan
        (ma_thanh_toan, khoa_dat_hang, dau_vet_yeu_cau, ma_chuyen_khoan, provider, ma_merchant, moi_truong,
         pham_vi_nhan, tien_vnd, trang_thai, tao_luc, het_han_luc, thu_lai_sau, cap_nhat_luc)
        VALUES (CAST(? AS UNSIGNED), ?, ?, ?, 'SEPAY', ?, ?, ?, ?, 'OPEN', UTC_TIMESTAMP(6),
          UTC_TIMESTAMP(6) + INTERVAL 15 MINUTE, UTC_TIMESTAMP(6) + INTERVAL 15 MINUTE, UTC_TIMESTAMP(6))`,
      [payment.id, input.key, input.fingerprint, transferCode, profile.merchant, profile.environment, profile.version, amount]);
      return;
    } catch (error) {
      if (!duplicateOn(error, "uq_yctt_transfer_code")) throw error;
    }
  }
  throw new ShippingAddressError(503, "TRANSFER_CODE_UNAVAILABLE", "Chưa thể cấp mã chuyển khoản. Vui lòng thử lại.");
}

export async function getPaymentRequest(account, id, withInstructions) {
  const orderId = readOrderId(id);
  const accountId = readOrderId(account);
  if (!orderId) throw new ShippingAddressError(400, "INVALID_ORDER_ID", "Mã đơn hàng không hợp lệ.");
  if (!accountId) throw new ShippingAddressError(401, "AUTH_INVALID", "Thông tin xác thực không hợp lệ.");
  let row;
  try {
    if (await hasPaymentRequestSchema()) {
      [[row]] = await db.execute(`SELECT ${paymentFields}, y.tien_vnd, tt.so_tien, dh.tong_tien, y.ma_chuyen_khoan,
        y.provider, y.ma_merchant, y.moi_truong, y.pham_vi_nhan, y.ly_do_dong,
        DATE_FORMAT(UTC_TIMESTAMP(6), '%Y-%m-%dT%H:%i:%s.%fZ') AS server_time,
        DATE_FORMAT(y.thanh_toan_luc, '%Y-%m-%dT%H:%i:%s.%fZ') AS paid_at,
        ${bankingSettlementProof} AS verified,
        EXISTS (SELECT 1 FROM giao_dich_sepay g WHERE g.ma_yeu_cau = y.ma_yeu_cau AND g.ket_qua = 'REVIEW'
          AND g.provider = y.provider AND g.ma_merchant = y.ma_merchant AND g.moi_truong = y.moi_truong
          AND g.pham_vi_nhan = y.pham_vi_nhan AND g.nguon = 'WEBHOOK' AND g.chieu = 'IN') AS has_review
        ${paymentJoin} ${bankingSettlementJoin} JOIN khach_hang kh ON kh.ma_kh = dh.ma_kh
        WHERE dh.ma_dh = CAST(? AS UNSIGNED) AND kh.ma_tk = CAST(? AS UNSIGNED)`, [orderId, accountId]);
    }
  } catch {
    throw new ShippingAddressError(503, "PAYMENT_READ_UNAVAILABLE", "Chưa thể đọc yêu cầu thanh toán lúc này.");
  }
  if (!row) throw new ShippingAddressError(404, "PAYMENT_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu thanh toán.");

  const profile = readSepayProfile();
  const inconsistentSettlement = !row.verified && (row.payment_status === "PAID" || row.request_status === "SETTLED");
  const hasReview = inconsistentSettlement || Boolean(row.has_review) || row.ly_do_dong === "EXPIRED_WITH_REVIEW";
  const displayStatus = getDisplayStatus(row, profile, hasReview);
  const amount = bankingAmount(row.tien_vnd);
  return {
    order_id: row.order_id, request_id: row.request_id, method: "BANKING", amount_vnd: amount,
    order_status: row.order_status, payment_status: row.payment_status, request_status: row.request_status,
    display_status: displayStatus, has_payment_review: hasReview, server_time: row.server_time,
    expires_at: row.expires_at, paid_at: row.verified ? row.paid_at : null,
    ...(withInstructions && { instructions: displayStatus === "PAYABLE" ? getInstructions(profile, amount, row.ma_chuyen_khoan) : null }),
  };
}

function getDisplayStatus(row, profile, hasReview) {
  if (row.request_status === "EXPIRED") return "EXPIRED";
  if (row.request_status === "CANCELLED" || row.order_status === "CANCELLED") return "CANCELLED";
  if (row.verified) return "PAID";
  if (row.payment_status === "PAID" || row.request_status === "SETTLED") return "UNDER_REVIEW";
  if (row.request_status === "OPEN" && row.server_time >= row.expires_at) return "EXPIRING";
  if (hasReview) return "UNDER_REVIEW";
  if (row.order_status !== "PENDING" || row.payment_status !== "PENDING" || row.request_status !== "OPEN"
      || row.tien_vnd !== row.so_tien || row.tien_vnd !== row.tong_tien || !/^EVA[0-9A-F]{20}$/.test(row.ma_chuyen_khoan)
      || !profile || row.provider !== "SEPAY" || row.ma_merchant !== profile.merchant
      || row.moi_truong !== profile.environment || row.pham_vi_nhan !== profile.version) return "PAYMENT_UNAVAILABLE";
  return "PAYABLE";
}

function getInstructions(profile, amount, transferCode) {
  const content = [profile.memoPrefix, transferCode].filter(Boolean).join(" ");
  const params = { acc: profile.account, bank: profile.bank, amount, des: content };
  return {
    bank_code: profile.bank, bank_display_name: profile.bankName, beneficiary: profile.beneficiary,
    account_number: profile.account, transfer_code: transferCode, transfer_content: content, amount_vnd: amount,
    environment: profile.environment, qr_mode: profile.mode, vietqr: params,
    qr_image_url: profile.mode === "LIVE" ? `https://vietqr.app/img?${new URLSearchParams(params)}` : null,
  };
}

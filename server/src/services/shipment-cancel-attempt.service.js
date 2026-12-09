import db from "../config/database.js";
import { ShipmentError } from "../utils/shipment-error.js";

const attemptFields = `
  CAST(ma_van_don AS CHAR) AS ma_van_don, cancel_request_id, status, result_code, verified_ghn_status,
  DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS created_at,
  DATE_FORMAT(updated_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS updated_at,
  DATE_FORMAT(dispatch_authorized_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS dispatch_authorized_at,
  DATE_FORMAT(finished_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS finished_at`;

export const openCancelStates = new Set(["RESERVED", "DISPATCHING", "UNKNOWN"]);
const attemptSchemaNotReady = () => new ShipmentError(
  503, "SHIPMENT_CANCEL_SCHEMA_NOT_READY", "Cơ sở dữ liệu chưa sẵn sàng để theo dõi yêu cầu hủy vận đơn.",
);

export async function requireCancelAttemptSchema() {
  const [[schema]] = await db.query(`SELECT
    (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'yeu_cau_huy_van_don' AND ENGINE = 'InnoDB') AS transaction_table,
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'yeu_cau_huy_van_don' AND COLUMN_NAME = 'open_shipment_id'
      AND EXTRA = 'STORED GENERATED') AS open_column,
    (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'yeu_cau_huy_van_don'
      AND INDEX_NAME IN ('uq_cancel_request_id', 'uq_open_shipment_cancel')) AS unique_parts,
    (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'yeu_cau_huy_van_don' AND NON_UNIQUE = 0 AND SEQ_IN_INDEX = 1
      AND ((INDEX_NAME = 'uq_cancel_request_id' AND COLUMN_NAME = 'cancel_request_id')
        OR (INDEX_NAME = 'uq_open_shipment_cancel' AND COLUMN_NAME = 'open_shipment_id'))) AS unique_indexes`);
  if (Number(schema.transaction_table) !== 1 || Number(schema.open_column) !== 1
      || Number(schema.unique_parts) !== 2 || Number(schema.unique_indexes) !== 2) throw attemptSchemaNotReady();
  try {
    await db.query(`SELECT ${attemptFields}, created_by FROM yeu_cau_huy_van_don LIMIT 0`);
  } catch (error) {
    if (["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"].includes(error.code)) throw attemptSchemaNotReady();
    throw error;
  }
}

export async function readCancelAttempt(connection, requestId, shipmentId, lock = false) {
  const [[attempt]] = await connection.execute(
    `SELECT ${attemptFields} FROM yeu_cau_huy_van_don WHERE cancel_request_id = ?${lock ? " FOR UPDATE" : ""}`,
    [requestId],
  );
  if (attempt && attempt.ma_van_don !== shipmentId) throw cancelAttemptConflict();
  return attempt;
}

export const cancelAttemptConflict = () => new ShipmentError(
  409, "SHIPMENT_CANCEL_REQUEST_CONFLICT", "Mã yêu cầu hủy đã được sử dụng cho vận đơn khác.",
);

export async function findOpenCancelAttempt(shipmentId) {
  try {
    const [[attempt]] = await db.execute(
      `SELECT ${attemptFields} FROM yeu_cau_huy_van_don WHERE open_shipment_id = CAST(? AS UNSIGNED)`,
      [shipmentId],
    );
    return attempt;
  } catch (error) {
    // Shipment-level reconciliation remains available for pre-009 waybills.
    if (error.code === "ER_NO_SUCH_TABLE") return undefined;
    if (error.code === "ER_BAD_FIELD_ERROR") throw attemptSchemaNotReady();
    throw error;
  }
}

export async function insertCancelAttempt(connection, shipmentId, requestId, adminId, fenced = false) {
  await connection.execute(
    `INSERT INTO yeu_cau_huy_van_don (ma_van_don, cancel_request_id, status, created_by, result_code,
      created_at, updated_at, finished_at)
     VALUES (CAST(? AS UNSIGNED), ?, ?, CAST(? AS UNSIGNED), ?, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6),
      IF(?, UTC_TIMESTAMP(6), NULL))`,
    [shipmentId, requestId, fenced ? "NOT_SENT" : "RESERVED", adminId, fenced ? "CANCEL_REQUEST_FENCED" : null, fenced],
  );
}

export async function updateCancelAttempt(connection, attempt, status, { code = null, verifiedStatus = null } = {}) {
  await connection.execute(
    `UPDATE yeu_cau_huy_van_don
     SET status = ?, result_code = ?, verified_ghn_status = ?, updated_at = UTC_TIMESTAMP(6),
         dispatch_authorized_at = IF(? = 'DISPATCHING', UTC_TIMESTAMP(6), dispatch_authorized_at),
         finished_at = IF(?, UTC_TIMESTAMP(6), NULL)
     WHERE cancel_request_id = ?`,
    [status, code, verifiedStatus, status, !openCancelStates.has(status), attempt.cancel_request_id],
  );
}

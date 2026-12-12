import { randomUUID } from "node:crypto";
import db from "../config/database.js";
import { getBankingLifecycle } from "./order-payment.service.js";
import { readGhnConfig } from "./ghn.service.js";
import { ShipmentError } from "../utils/shipment-error.js";
import {
  cancelAttemptConflict, findOpenCancelAttempt, insertCancelAttempt, openCancelStates,
  readCancelAttempt, requireCancelAttemptSchema, updateCancelAttempt,
} from "./shipment-cancel-attempt.service.js";
import {
  buildGhnShipmentPayload, cancelGhnShipment, createGhnShipment, lookupGhnShipment, requireGhnShipmentConfig,
} from "./ghn-shipment.service.js";

const RECONCILABLE = ["CREATING", "UNKNOWN", "CREATED"];
const CANCELLATION_PENDING = ["CANCELLING", "CANCEL_UNKNOWN"];
const GHN_CANCELLABLE = new Set(["ready_to_pick", "picking", "money_collect_picking"]);
// DATETIME in migration 008 has second precision. Advance it on every result so
// a concurrent read cannot match the same revision after a change and reversal.
const NEXT_REVISION = "GREATEST(UTC_TIMESTAMP(), TIMESTAMPADD(SECOND, 1, updated_at))";
const GHN_DELIVERY_BLOCKED = new Set([
  "waiting_to_return", "return", "return_transporting", "return_sorting", "returning", "return_fail", "returned",
  "cancel", "lost", "damage", "scrap", "exception",
]);
const SHIPMENT_FIELDS = `
  CAST(ma_van_don AS CHAR) AS ma_van_don, CAST(ma_dh AS CHAR) AS ma_dh,
  provider, attempt_no, client_order_code, ghn_order_code, ghn_shop_id, environment,
  trang_thai_xu_ly, trang_thai_ghn, is_active, cod_amount, payment_type_id,
  phi_van_chuyen_thuc_te, last_error_code,
  DATE_FORMAT(estimated_delivery_at, '%Y-%m-%dT%H:%i:%sZ') AS estimated_delivery_at,
  DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at,
  DATE_FORMAT(updated_at, '%Y-%m-%dT%H:%i:%sZ') AS updated_at,
  DATE_FORMAT(ghn_created_at, '%Y-%m-%dT%H:%i:%sZ') AS ghn_created_at,
  DATE_FORMAT(last_synced_at, '%Y-%m-%dT%H:%i:%sZ') AS last_synced_at,
  DATE_FORMAT(cancelled_at, '%Y-%m-%dT%H:%i:%sZ') AS cancelled_at`;

const schemaNotReady = () => new ShipmentError(503, "SHIPMENT_SCHEMA_NOT_READY", "Cơ sở dữ liệu chưa sẵn sàng cho vận đơn GHN.");
const orderNotFound = () => new ShipmentError(404, "SHIPMENT_ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");
const shipmentNotFound = () => new ShipmentError(404, "SHIPMENT_NOT_FOUND", "Không tìm thấy vận đơn thuộc đơn hàng này.");
const hasActiveShipment = () => new ShipmentError(409, "SHIPMENT_ACTIVE", "Đơn hàng đang có vận đơn hoạt động. Vui lòng kiểm tra danh sách vận đơn và đối soát khi cần.");

export async function withShipmentTransaction(work) {
  const connection = await db.getConnection();
  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();
    let result;
    try {
      result = await work(connection);
    } catch (error) {
      await connection.rollback();
      throw error;
    }
    // On a lost commit acknowledgement, the caller must stop. The database may have committed.
    await connection.commit();
    return result;
  } catch (error) {
    if (!(error instanceof ShipmentError)) connection.destroy();
    throw error;
  } finally {
    connection.release();
  }
}

async function requireSchema() {
  const [[schema]] = await db.query(`SELECT
    (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME IN ('don_hang', 'van_don') AND ENGINE = 'InnoDB') AS transaction_tables,
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'don_hang' AND DATA_TYPE = 'json'
       AND COLUMN_NAME IN ('shipping_address_snapshot', 'shipping_quote_snapshot')) AS snapshots,
    (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'van_don'
       AND COLUMN_NAME = 'active_order_id' AND EXTRA = 'STORED GENERATED') AS active_column,
    (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'van_don'
       AND INDEX_NAME = 'uq_active_shipment' AND NON_UNIQUE = 0) AS active_index_parts,
    (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'van_don'
       AND INDEX_NAME = 'uq_active_shipment' AND SEQ_IN_INDEX = 1 AND COLUMN_NAME = 'active_order_id'
       AND NON_UNIQUE = 0) AS active_index`);
  if (Number(schema.transaction_tables) !== 2 || Number(schema.snapshots) !== 2 || Number(schema.active_column) !== 1
      || Number(schema.active_index_parts) !== 1 || Number(schema.active_index) !== 1) throw schemaNotReady();
  try {
    await db.query(`SELECT ${SHIPMENT_FIELDS}, request_snapshot, created_by FROM van_don LIMIT 0`);
  } catch (error) {
    if (["ER_BAD_FIELD_ERROR", "ER_NO_SUCH_TABLE"].includes(error.code)) throw schemaNotReady();
    throw error;
  }
}

async function activeShipment(connection, orderId, lock = true) {
  const [[active]] = await connection.execute(
    `SELECT trang_thai_xu_ly, trang_thai_ghn, ghn_order_code, last_error_code, environment, ghn_shop_id
     FROM van_don WHERE active_order_id = CAST(? AS UNSIGNED) ${lock ? "FOR UPDATE" : ""}`,
    [orderId],
  );
  return active;
}

const preflightFailureCodes = ["GHN_SHIPMENT_PICKUP_UNVERIFIED", "GHN_SHIPMENT_ADDRESS_UNVERIFIED"];

async function requireKnownLegacyResults(connection, orderId) {
  const [[unverified]] = await connection.execute(
    `SELECT 1 FROM van_don WHERE ma_dh = CAST(? AS UNSIGNED)
       AND trang_thai_xu_ly = 'FAILED'
       AND (is_active <> 0 OR ghn_order_code IS NOT NULL OR last_error_code IS NULL
         OR CAST(last_error_code AS BINARY) NOT IN (?, ?))
       LIMIT 1`, [orderId, ...preflightFailureCodes],
  );
  if (unverified) {
    throw new ShipmentError(409, "SHIPMENT_LEGACY_RESULT_UNVERIFIED", "Lần tạo vận đơn trước cần được xác minh với GHN trước khi thao tác trên đơn hàng.");
  }
}

const hasGhnCode = row => /^[A-Z0-9][A-Z0-9-]{3,49}$/.test(row.ghn_order_code ?? "");
const isVerifiedCancellation = row => row.trang_thai_xu_ly === "CANCELLED" && row.is_active === 0
  && row.trang_thai_ghn === "cancel" && hasGhnCode(row) && Boolean(row.cancelled_at) && row.last_error_code === null;

// The caller holds the parent order lock before consulting shipment state.
export async function assertShipmentAllowsOrderStatus(connection, orderId, nextStatus, { lock = true, allowMissingSchema = true } = {}) {
  const deliveryStatus = nextStatus === "SHIPPING" || nextStatus === "COMPLETED";
  let provider, quoteEnvironment, quoteShop;
  let legacyOrderSchema = false;
  if (deliveryStatus) {
    try {
      const [[order]] = await connection.execute(
        `SELECT JSON_UNQUOTE(JSON_EXTRACT(shipping_quote_snapshot, '$.provider')) AS provider,
         JSON_UNQUOTE(JSON_EXTRACT(shipping_quote_snapshot, '$.environment')) AS environment,
         JSON_UNQUOTE(JSON_EXTRACT(shipping_quote_snapshot, '$.pickup.shop_id')) AS shop
         FROM don_hang WHERE ma_dh = CAST(? AS UNSIGNED)`, [orderId],
      );
      if (!order) throw orderNotFound();
      provider = order.provider;
      quoteEnvironment = order.environment;
      quoteShop = order.shop;
    } catch (error) {
      if (error.code !== "ER_BAD_FIELD_ERROR") throw error;
      legacyOrderSchema = true;
    }
  }

  let active;
  try {
    active = await activeShipment(connection, orderId, lock);
    if (legacyOrderSchema) throw schemaNotReady();
    await requireKnownLegacyResults(connection, orderId);
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE" && provider !== "GHN" && allowMissingSchema) return;
    if (["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"].includes(error.code)) throw schemaNotReady();
    throw error;
  }

  const config = deliveryStatus && active && readGhnConfig();
  const production = (process.env.GHN_ENVIRONMENT ?? "STAGING") !== "STAGING"
    || active?.environment === "PRODUCTION" || quoteEnvironment === "PRODUCTION";
  const matchesProduction = config?.environment === "PRODUCTION" && active.environment === "PRODUCTION"
    && quoteEnvironment === "PRODUCTION" && active.ghn_shop_id === config.shopId && quoteShop === String(config.shopId);
  const verified = (!production || matchesProduction) && active?.trang_thai_xu_ly === "CREATED" && hasGhnCode(active)
    && Boolean(active.trang_thai_ghn) && active.last_error_code === null;
  if ((!active && provider !== "GHN")
      || (verified && nextStatus === "SHIPPING" && !GHN_DELIVERY_BLOCKED.has(active.trang_thai_ghn))
      || (verified && nextStatus === "COMPLETED" && active.trang_thai_ghn === "delivered")) return;

  throw new ShipmentError(409, "SHIPMENT_ORDER_STATUS_CONFLICT", active
    ? "Vận đơn GHN đang hoạt động hoặc cần đối soát. Chưa thể chuyển trạng thái đơn hàng."
    : "Đơn hàng sử dụng GHN cần vận đơn đang hoạt động và đã được xác minh.");
}

// The caller holds the parent order lock before locking the shipment history.
export async function assertShipmentAllowsReturnToPacking(connection, orderId) {
  try {
    await requireKnownLegacyResults(connection, orderId);
    const [shipments] = await connection.execute(
      `SELECT trang_thai_xu_ly, trang_thai_ghn, ghn_order_code, cancelled_at, last_error_code, is_active
       FROM van_don WHERE ma_dh = CAST(? AS UNSIGNED) ORDER BY attempt_no DESC FOR UPDATE`, [orderId],
    );
    const onlyKnownResults = shipments.every(row => isVerifiedCancellation(row)
      || (row.trang_thai_xu_ly === "FAILED" && row.is_active === 0
        && row.ghn_order_code === null && preflightFailureCodes.includes(row.last_error_code)));

    if (!onlyKnownResults || !shipments.some(isVerifiedCancellation)) {
      throw new ShipmentError(409, "SHIPMENT_RETURN_TO_PACKING_BLOCKED",
        "Chỉ được đưa đơn hàng về đóng gói khi vận đơn GHN đã được xác nhận hủy và không còn kết quả chưa xác định.");
    }
  } catch (error) {
    if (["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"].includes(error.code)) throw schemaNotReady();
    throw error;
  }
}


async function readShipment(connection, orderId, shipmentId, lock = false) {
  const [[shipment]] = await connection.execute(
    `SELECT ${SHIPMENT_FIELDS} FROM van_don
     WHERE ma_van_don = CAST(? AS UNSIGNED) AND ma_dh = CAST(? AS UNSIGNED)${lock ? " FOR UPDATE" : ""}`,
    [shipmentId, orderId],
  );
  if (!shipment) throw shipmentNotFound();
  return shipment;
}

function assertScope(shipment, config) {
  if (shipment.provider !== "GHN" || shipment.environment !== config.environment || shipment.ghn_shop_id !== config.shopId) {
    throw new ShipmentError(409, "SHIPMENT_SCOPE_MISMATCH", "Môi trường hoặc shop GHN hiện tại không khớp với vận đơn đã lưu.");
  }
}

async function lockOrder(connection, orderId) {
  const [[order]] = await connection.execute(
    "SELECT trang_thai FROM don_hang WHERE ma_dh = CAST(? AS UNSIGNED) FOR UPDATE", [orderId],
  );
  if (!order) throw orderNotFound();
  return order;
}

async function reserve(orderId, creatorId, config) {
  return withShipmentTransaction(async connection => {
    const [[order]] = await connection.execute(
      `SELECT trang_thai, tong_tien, phi_van_chuyen, shipping_address_snapshot, shipping_quote_snapshot
       FROM don_hang WHERE ma_dh = CAST(? AS UNSIGNED) FOR UPDATE`, [orderId],
    );
    if (!order) throw orderNotFound();
    if (await activeShipment(connection, orderId)) throw hasActiveShipment();
    await requireKnownLegacyResults(connection, orderId);
    if (!["CONFIRMED", "PACKING"].includes(order.trang_thai)) {
      throw new ShipmentError(409, "SHIPMENT_ORDER_INELIGIBLE", "Chỉ đơn đã xác nhận hoặc đang đóng gói mới đủ điều kiện tạo vận đơn.");
    }

    const [payments] = await connection.execute(
      `SELECT CAST(ma_thanh_toan AS CHAR) AS id, phuong_thuc, trang_thai, so_tien, ma_giao_dich
       FROM thanh_toan WHERE ma_dh = CAST(? AS UNSIGNED) FOR UPDATE`, [orderId],
    );
    const [details] = await connection.execute(
      `SELECT ten_san_pham, sku, so_luong FROM chi_tiet_don_hang
       WHERE ma_dh = CAST(? AS UNSIGNED) ORDER BY ma_bien_the FOR UPDATE`, [orderId],
    );
    const [[{ last_attempt }]] = await connection.execute(
      `SELECT COALESCE(MAX(attempt_no), 0) AS last_attempt FROM van_don WHERE ma_dh = CAST(? AS UNSIGNED)`, [orderId],
    );

    // A random reference separates independent EVA databases that may share a staging shop.
    const clientCode = `EVA-${randomUUID().replaceAll("-", "")}`;
    const payload = buildGhnShipmentPayload(config, order, details, payments, clientCode);
    if (payments[0]?.phuong_thuc === "BANKING") {
      if (!(await getBankingLifecycle(connection, orderId))?.verified) {
        throw new ShipmentError(422, "SHIPMENT_PAYMENT_INVALID", "Thanh toán chuyển khoản chưa có bằng chứng SePay hợp lệ.");
      }
      if (config.environment === "PRODUCTION") {
        const [[settlement]] = await connection.execute(
          `SELECT 1 FROM yeu_cau_thanh_toan WHERE ma_thanh_toan=CAST(? AS UNSIGNED) AND provider='SEPAY' AND moi_truong='LIVE'`,
          [payments[0].id],
        );
        if (!settlement) {
          throw new ShipmentError(422, "SHIPMENT_PAYMENT_INVALID", "Đơn chuyển khoản cần thanh toán SePay LIVE để tạo vận đơn Production.");
        }
      }
    }
    await connection.execute(
      `INSERT INTO van_don (
        ma_dh, attempt_no, client_order_code, ghn_shop_id, environment, trang_thai_xu_ly, is_active,
        cod_amount, payment_type_id, request_snapshot, created_by, created_at, updated_at
      ) VALUES (CAST(? AS UNSIGNED), ?, ?, ?, ?, 'CREATING', 1, ?, ?, ?, CAST(? AS UNSIGNED), UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
      [orderId, Number(last_attempt) + 1, clientCode, config.shopId, config.environment,
        payload.cod_amount, payload.payment_type_id, JSON.stringify(payload), creatorId],
    );
    const [[{ id }]] = await connection.query("SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id");
    return { id, payload, address: order.shipping_address_snapshot };
  });
}

async function storeResult(orderId, shipmentId, outcome, config, clientCode, original) {
  try {
    return await withShipmentTransaction(async connection => {
      // Share the parent-first lock order with reservation, cancellation and status changes.
      await lockOrder(connection, orderId);
      const current = await readShipment(connection, orderId, shipmentId, true);
      if (current.provider !== "GHN" || current.environment !== config.environment
          || current.ghn_shop_id !== config.shopId || current.client_order_code !== clientCode) {
        throw new ShipmentError(409, "SHIPMENT_SCOPE_MISMATCH", "Thông tin vận đơn đã thay đổi trong lúc xác minh với GHN.");
      }
      if (!RECONCILABLE.includes(current.trang_thai_xu_ly)) {
        if (current.trang_thai_xu_ly === "CANCELLED") {
          throw new ShipmentError(409, "SHIPMENT_RECONCILE_INELIGIBLE", "Vận đơn đã được xác nhận hủy. Vui lòng tải lại lịch sử.");
        }
        return current;
      }

      const alreadyCreated = current.trang_thai_xu_ly === "CREATED";
      if (alreadyCreated && outcome.state === "CREATED" && current.ghn_order_code !== outcome.orderCode) {
        throw new ShipmentError(409, "GHN_SHIPMENT_IDENTITY_MISMATCH", "Mã vận đơn GHN không khớp với lần tạo đang được đối soát.");
      }
      if (alreadyCreated && (original?.trang_thai_xu_ly !== "CREATED" || current.updated_at !== original.updated_at)) return current;

      const cancelled = original && outcome.state === "CREATED" && outcome.status === "cancel";
      const state = cancelled ? "CANCELLED" : alreadyCreated ? "CREATED" : outcome.state;
      await connection.execute(
        `UPDATE van_don SET trang_thai_xu_ly = ?, is_active = ?,
           cancelled_at = IF(? = 'CANCELLED', UTC_TIMESTAMP(), NULL),
           ghn_order_code = COALESCE(?, ghn_order_code), trang_thai_ghn = COALESCE(?, trang_thai_ghn),
           phi_van_chuyen_thuc_te = COALESCE(?, phi_van_chuyen_thuc_te),
           estimated_delivery_at = COALESCE(?, estimated_delivery_at), ghn_created_at = COALESCE(?, ghn_created_at),
           last_error_code = ?, last_synced_at = IF(? IS NULL, last_synced_at, UTC_TIMESTAMP()), updated_at = ${NEXT_REVISION}
         WHERE ma_van_don = CAST(? AS UNSIGNED) AND trang_thai_xu_ly = ?`,
        [state, ["FAILED", "CANCELLED"].includes(state) ? 0 : 1, state, outcome.orderCode ?? null, outcome.status ?? null,
          outcome.fee ?? null, outcome.eta ?? null, outcome.createdAt ?? null, outcome.code ?? null, outcome.status ?? null,
          shipmentId, current.trang_thai_xu_ly],
      );
      return readShipment(connection, orderId, shipmentId);
    });
  } catch (error) {
    if (error instanceof ShipmentError) throw error;
    throw new ShipmentError(503, "SHIPMENT_RESULT_UNCONFIRMED", "Chưa xác nhận được việc lưu kết quả. Vui lòng tải lại danh sách vận đơn và đối soát.");
  }
}

export async function createShipment(orderId, creatorId) {
  const config = requireGhnShipmentConfig({ forCreate: true });
  await requireSchema();
  let reservation;
  try {
    reservation = await reserve(orderId, creatorId, config);
  } catch (error) {
    if (error instanceof ShipmentError) throw error;
    if (["ER_BAD_FIELD_ERROR", "ER_NO_SUCH_TABLE"].includes(error.code)) throw schemaNotReady();
    throw new ShipmentError(503, "SHIPMENT_RESERVATION_UNCONFIRMED", "Chưa xác nhận được lần tạo vận đơn. Vui lòng tải lại danh sách vận đơn trước khi thao tác.");
  }

  const outcome = await createGhnShipment(config, reservation.payload, reservation.address);
  return storeResult(orderId, reservation.id, outcome, config, reservation.payload.client_order_code);
}

export async function listShipments(orderId) {
  await requireSchema();
  const [[order]] = await db.execute("SELECT 1 FROM don_hang WHERE ma_dh = CAST(? AS UNSIGNED)", [orderId]);
  if (!order) throw orderNotFound();
  const [shipments] = await db.execute(
    `SELECT ${SHIPMENT_FIELDS} FROM van_don WHERE ma_dh = CAST(? AS UNSIGNED) ORDER BY attempt_no DESC`, [orderId],
  );
  return shipments;
}

export async function getShipment(orderId, shipmentId) {
  await requireSchema();
  return readShipment(db, orderId, shipmentId);
}

async function writeCancellationShipment(connection, current, result, state, code) {
  await connection.execute(
    `UPDATE van_don SET trang_thai_xu_ly = ?, is_active = ?,
       cancelled_at = IF(? = 'CANCELLED', UTC_TIMESTAMP(), NULL),
       trang_thai_ghn = COALESCE(?, trang_thai_ghn), phi_van_chuyen_thuc_te = COALESCE(?, phi_van_chuyen_thuc_te),
       estimated_delivery_at = COALESCE(?, estimated_delivery_at), ghn_created_at = COALESCE(?, ghn_created_at),
       last_error_code = ?, last_synced_at = IF(? IS NULL, last_synced_at, UTC_TIMESTAMP()), updated_at = ${NEXT_REVISION}
     WHERE ma_van_don = CAST(? AS UNSIGNED)`,
    [state, state === "CANCELLED" ? 0 : 1, state, result.status ?? null, result.fee ?? null,
      result.eta ?? null, result.createdAt ?? null, code, result.status ?? null, current.ma_van_don],
  );
  return readShipment(connection, current.ma_dh, current.ma_van_don);
}

function requireSameWaybill(current, original) {
  if (current.client_order_code !== original.client_order_code || current.ghn_order_code !== original.ghn_order_code
      || current.cod_amount !== original.cod_amount || current.payment_type_id !== original.payment_type_id) {
    throw new ShipmentError(409, "GHN_SHIPMENT_IDENTITY_MISMATCH", "Thông tin định danh vận đơn đã thay đổi.");
  }
}

async function withCancelAttempt(orderId, shipmentId, requestId, config, work, phase = "RESULT") {
  try {
    return await withShipmentTransaction(async connection => {
      const order = await lockOrder(connection, orderId);
      const shipment = await readShipment(connection, orderId, shipmentId, true);
      assertScope(shipment, config);
      const attempt = await readCancelAttempt(connection, requestId, shipmentId, true);
      return work(connection, order, shipment, attempt);
    });
  } catch (error) {
    if (error instanceof ShipmentError) throw error;
    if (error.code === "ER_DUP_ENTRY") throw cancelAttemptConflict();
    throw new ShipmentError(503, `SHIPMENT_CANCEL_${phase}_UNCONFIRMED`,
      "Chưa xác nhận được việc lưu yêu cầu hủy. Vui lòng đối soát theo mã yêu cầu.");
  }
}

async function reserveCancellation(orderId, shipmentId, requestId, adminId, config) {
  return withCancelAttempt(orderId, shipmentId, requestId, config, async (connection, order, shipment, attempt) => {
    if (attempt) return { shipment, attempt };
    if (!["CONFIRMED", "PACKING", "SHIPPING"].includes(order.trang_thai)
        || shipment.trang_thai_xu_ly !== "CREATED" || !hasGhnCode(shipment) || shipment.is_active !== 1) {
      throw new ShipmentError(409, "SHIPMENT_CANCEL_INELIGIBLE", "Đơn hoặc vận đơn hiện tại chưa đủ điều kiện hủy vận đơn GHN.");
    }
    await requireKnownLegacyResults(connection, orderId);
    await insertCancelAttempt(connection, shipmentId, requestId, adminId);
    const reserved = await writeCancellationShipment(connection, shipment, {}, "CANCELLING", shipment.last_error_code);
    return { shipment: reserved, attempt: await readCancelAttempt(connection, requestId, shipmentId), ownsReservation: true };
  }, "RESERVATION");
}

async function authorizeCancelDispatch(config, original, requestId) {
  return withCancelAttempt(original.ma_dh, original.ma_van_don, requestId, config,
    async (connection, _order, shipment, attempt) => {
      requireSameWaybill(shipment, original);
      if (attempt?.status !== "RESERVED" || shipment.trang_thai_xu_ly !== "CANCELLING") return { shipment, attempt };
      await updateCancelAttempt(connection, attempt, "DISPATCHING");
      return { shipment, attempt: await readCancelAttempt(connection, requestId, shipment.ma_van_don), ownsDispatch: true };
    }, "DISPATCH");
}

async function recordTrackedOutcome(connection, shipment, attempt, outcome, status, code) {
  const shipmentState = status === "CANCELLED" ? "CANCELLED" : status === "UNKNOWN" ? "CANCEL_UNKNOWN" : "CREATED";
  const shipmentCode = status === "CANCELLED" ? null : code === "CANCEL_REQUEST_FENCED" ? shipment.last_error_code : code;
  const updated = await writeCancellationShipment(connection, shipment, outcome, shipmentState, shipmentCode);
  await updateCancelAttempt(connection, attempt, status, {
    code, verifiedStatus: ["REJECTED", "CANCELLED"].includes(status) ? outcome.status : null,
  });
  return { shipment: updated, attempt: await readCancelAttempt(connection, attempt.cancel_request_id, shipment.ma_van_don) };
}

async function storeTrackedCancellation(config, original, requestId, outcome, status, code, from, expectedRevision) {
  return withCancelAttempt(original.ma_dh, original.ma_van_don, requestId, config,
    async (connection, _order, shipment, attempt) => {
      requireSameWaybill(shipment, original);
      if (!from.includes(attempt?.status) || !CANCELLATION_PENDING.includes(shipment.trang_thai_xu_ly)
          || (expectedRevision && attempt.updated_at !== expectedRevision)) {
        return { shipment, attempt };
      }
      return recordTrackedOutcome(connection, shipment, attempt, outcome, status, code);
    });
}

export async function cancelShipment(orderId, shipmentId, requestId, adminId) {
  const config = requireGhnShipmentConfig({ forWrite: true });
  await requireSchema();
  await requireCancelAttemptSchema();
  const reservation = await reserveCancellation(orderId, shipmentId, requestId, adminId, config);
  if (!reservation.ownsReservation) return reservation;

  const { shipment } = reservation;
  const finishPreflight = (outcome, status, code) =>
    storeTrackedCancellation(config, shipment, requestId, outcome, status, code, ["RESERVED"]);
  const before = await lookupGhnShipment(config, shipment, { refreshFee: false });
  if (before.state !== "CREATED") return finishPreflight({}, "NOT_SENT", "GHN_CANCEL_PREFLIGHT_UNVERIFIED");
  if (before.status === "cancel") return finishPreflight(before, "CANCELLED", "GHN_CANCEL_CONFIRMED");
  if (!GHN_CANCELLABLE.has(before.status)) return finishPreflight(before, "NOT_SENT", "GHN_CANCEL_INELIGIBLE");

  // A durable authorization is a point of no return for NOT_SENT. Only the caller that
  // receives this commit acknowledgment is allowed to issue the provider POST.
  const authorization = await authorizeCancelDispatch(config, shipment, requestId);
  if (!authorization.ownsDispatch) return authorization;

  const finishDispatch = (outcome, status, code) =>
    storeTrackedCancellation(config, shipment, requestId, outcome, status, code, ["DISPATCHING", "UNKNOWN"]);
  const cancellation = await cancelGhnShipment(config, shipment.ghn_order_code);
  if (cancellation.code) return finishDispatch({}, "UNKNOWN", cancellation.code);

  const after = await lookupGhnShipment(config, shipment);
  if (after.state === "CREATED" && after.status === "cancel") return finishDispatch(after, "CANCELLED", "GHN_CANCEL_CONFIRMED");
  if (!cancellation.accepted && after.state === "CREATED") return finishDispatch(after, "REJECTED", "GHN_CANCEL_REJECTED");
  return finishDispatch({}, "UNKNOWN", after.code ?? "GHN_CANCEL_UNCONFIRMED");
}

export async function getShipmentCancelAttempt(orderId, shipmentId, requestId) {
  await requireSchema();
  await requireCancelAttemptSchema();
  const shipment = await readShipment(db, orderId, shipmentId);
  const attempt = await readCancelAttempt(db, requestId, shipmentId);
  if (!attempt) throw new ShipmentError(404, "SHIPMENT_CANCEL_REQUEST_NOT_FOUND", "Chưa ghi nhận mã yêu cầu hủy này.");
  // A cancellation may have committed between the two reads.
  const current = attempt.status === "CANCELLED" && shipment.trang_thai_xu_ly !== "CANCELLED"
    ? await readShipment(db, orderId, shipmentId) : shipment;
  return { shipment: current, attempt };
}

async function reconcileTrackedCancellation(config, original, attempt) {
  // A prior verified detail and durable dispatch are required before relaxing the reference match.
  const allowEmptyCancelledReference = CANCELLATION_PENDING.includes(original.trang_thai_xu_ly)
    && hasGhnCode(original) && Boolean(original.last_synced_at && original.trang_thai_ghn)
    && attempt.ma_van_don === original.ma_van_don && Boolean(attempt.dispatch_authorized_at)
    && (attempt.status === "DISPATCHING" || attempt.status === "UNKNOWN");
  const outcome = await lookupGhnShipment(config, original, { allowEmptyCancelledReference });
  if (outcome.state === "CREATED" && outcome.status === "cancel") {
    return storeTrackedCancellation(config, original, attempt.cancel_request_id, outcome,
      "CANCELLED", "GHN_CANCEL_CONFIRMED", ["RESERVED", "DISPATCHING", "UNKNOWN"]);
  }
  // A non-terminal read from GHN can never supply rejection or no-dispatch evidence.
  if (attempt.status === "DISPATCHING" || attempt.status === "UNKNOWN") {
    return storeTrackedCancellation(config, original, attempt.cancel_request_id, {},
      "UNKNOWN", outcome.code ?? "GHN_CANCEL_UNCONFIRMED", ["DISPATCHING", "UNKNOWN"], attempt.updated_at);
  }
  return { shipment: original, attempt };
}

export async function reconcileShipmentCancelAttempt(orderId, shipmentId, requestId, adminId) {
  const config = requireGhnShipmentConfig();
  await requireSchema();
  await requireCancelAttemptSchema();
  const current = await withCancelAttempt(orderId, shipmentId, requestId, config,
    async (connection, _order, shipment, attempt) => {
      if (!attempt) {
        // Insert a terminal reservation under the same locks as Cancel. A delayed
        // Cancel with this UUID will see it, even if no original request ever arrived.
        await insertCancelAttempt(connection, shipmentId, requestId, adminId, true);
        return { shipment, attempt: await readCancelAttempt(connection, requestId, shipmentId) };
      }
      if (attempt.status === "RESERVED" && shipment.trang_thai_xu_ly === "CANCELLING") {
        return recordTrackedOutcome(connection, shipment, attempt, {}, "NOT_SENT", "CANCEL_REQUEST_FENCED");
      }
      return { shipment, attempt };
    });
  return openCancelStates.has(current.attempt.status)
    ? reconcileTrackedCancellation(config, current.shipment, current.attempt)
    : current;
}

export async function reconcileShipment(orderId, shipmentId) {
  const config = requireGhnShipmentConfig();
  await requireSchema();
  const shipment = await readShipment(db, orderId, shipmentId);
  assertScope(shipment, config);
  if (shipment.trang_thai_xu_ly === "CANCELLED") return shipment;
  const reconcilingCancel = CANCELLATION_PENDING.includes(shipment.trang_thai_xu_ly);
  if (!reconcilingCancel && !RECONCILABLE.includes(shipment.trang_thai_xu_ly)) {
    throw new ShipmentError(409, "SHIPMENT_RECONCILE_INELIGIBLE", "Trạng thái vận đơn hiện tại không hỗ trợ đối soát.");
  }
  if (reconcilingCancel) {
    const attempt = await findOpenCancelAttempt(shipmentId);
    if (attempt) return (await reconcileTrackedCancellation(config, shipment, attempt)).shipment;
  }
  const outcome = await lookupGhnShipment(config, shipment);
  if (!reconcilingCancel) return storeResult(orderId, shipmentId, outcome, config, shipment.client_order_code, shipment);

  // Legacy pending shipments have no attempt UUID. Only a verified cancellation
  // can deactivate them. The revision prevents this result from touching a newer attempt.
  return withShipmentTransaction(async connection => {
    await lockOrder(connection, orderId);
    const current = await readShipment(connection, orderId, shipmentId, true);
    assertScope(current, config);
    requireSameWaybill(current, shipment);
    if (current.updated_at !== shipment.updated_at || !CANCELLATION_PENDING.includes(current.trang_thai_xu_ly)) return current;
    const cancelled = outcome.state === "CREATED" && outcome.status === "cancel";
    return writeCancellationShipment(connection, current, outcome, cancelled ? "CANCELLED" : "CANCEL_UNKNOWN",
      cancelled ? null : outcome.code ?? "GHN_CANCEL_UNCONFIRMED");
  });
}

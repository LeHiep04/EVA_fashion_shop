import db from "../config/database.js";
import { ShipmentError } from "../utils/shipment-error.js";
import { customerCancellationStages } from "./order.service.js";
import { assertShipmentAllowsOrderStatus } from "./shipment.service.js";

export async function readCustomerTracking(order) {
  const id = String(order.ma_dh);
  let shipment = null;
  try {
    const [[row]] = await db.query(`SELECT ghn_order_code code, trang_thai_xu_ly state, trang_thai_ghn status,
      is_active, DATE_FORMAT(last_synced_at,'%Y-%m-%dT%H:%i:%sZ') last_synced_at,
      DATE_FORMAT(estimated_delivery_at,'%Y-%m-%dT%H:%i:%sZ') estimated_delivery_at
      FROM van_don WHERE ma_dh=CAST(? AS UNSIGNED) AND provider='GHN' ORDER BY is_active DESC, attempt_no DESC LIMIT 1`, [id]);
    if (row) shipment = { ...row, code: /^[A-Z0-9][A-Z0-9-]{3,49}$/.test(row.code ?? "") ? row.code : null };
  } catch (error) {
    if (!["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"].includes(error.code)) throw error;
    return { shipment: null, tracking_available: false, can_cancel: false };
  }
  let canCancel = customerCancellationStages.includes(order.trang_thai) && order.phuong_thuc === "COD" &&
    ["PENDING", "FAILED"].includes(order.trang_thai_thanh_toan) && order.da_ghi_nhan_kho_va_luot === 1;
  if (canCancel) {
    try { await assertShipmentAllowsOrderStatus(db,id,"CANCELLED",{lock:false,allowMissingSchema:false}); }
    catch (error) { if (!(error instanceof ShipmentError)) throw error; canCancel = false; }
  }
  return { shipment, tracking_available: true, can_cancel: canCancel };
}

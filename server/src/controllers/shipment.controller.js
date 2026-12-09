import {
  cancelShipment, createShipment, getShipment, getShipmentCancelAttempt, listShipments, reconcileShipment,
  reconcileShipmentCancelAttempt,
} from "../services/shipment.service.js";
import { openCancelStates } from "../services/shipment-cancel-attempt.service.js";
import { ShipmentError } from "../utils/shipment-error.js";
import { readOrderId } from "../utils/order-id.js";

function shipmentId(value) {
  const id = readOrderId(value);
  if (!id) throw new ShipmentError(400, "SHIPMENT_ID_INVALID", "Mã đơn hàng hoặc mã vận đơn không hợp lệ.");
  return id;
}

function requireEmptyRequest(req) {
  const { body } = req;
  const hasBody = Number(req.headers["content-length"]) > 0 || req.headers["transfer-encoding"] !== undefined;
  if (Object.keys(req.query).length || (hasBody && !req.is("application/json")) || (body !== undefined && (
    body === null || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length
  ))) throw new ShipmentError(400, "SHIPMENT_INPUT_NOT_ALLOWED", "Chỉ gửi mã trên đường dẫn khi tạo hoặc đối soát vận đơn.");
}

function cancelRequestId(value) {
  if (typeof value !== "string" || value.length !== 36
      || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)) {
    throw new ShipmentError(400, "SHIPMENT_CANCEL_REQUEST_ID_INVALID", "Mã yêu cầu hủy phải là UUID phiên bản 4.");
  }
  return value.toLowerCase();
}

function cancelAdmin(req) {
  const id = readOrderId(req.user.ma_tk);
  if (!id) throw new ShipmentError(403, "SHIPMENT_ADMIN_INVALID", "Tài khoản quản trị không hợp lệ.");
  return id;
}

function sendCancelAttempt(res, { shipment, attempt }) {
  return res.status(openCancelStates.has(attempt.status) ? 202 : 200).json({
    success: true, data: shipment, cancel_attempt: attempt,
  });
}

function sendResult(res, data, successStatus) {
  if (data.trang_thai_xu_ly === "FAILED") {
    const pickup = data.last_error_code === "GHN_SHIPMENT_PICKUP_UNVERIFIED";
    return res.status(503).json({
      success: false, code: data.last_error_code,
      message: pickup ? "Chưa xác minh được kho gửi theo danh mục GHN."
        : "Chưa xác minh được địa chỉ nhận hàng theo danh mục GHN.", data,
    });
  }
  if (data.trang_thai_xu_ly !== "CREATED" || data.last_error_code) {
    return res.status(202).json({
      success: true, code: data.last_error_code ?? "GHN_SHIPMENT_UNCERTAIN",
      message: "Chưa xác nhận được kết quả GHN. Vui lòng đối soát lại vận đơn.", data,
    });
  }
  return res.status(successStatus).json({ success: true, data });
}

export async function createOrderShipment(req, res, next) {
  try {
    requireEmptyRequest(req);
    const creatorId = readOrderId(req.user.ma_tk);
    if (!creatorId) throw new ShipmentError(403, "SHIPMENT_ADMIN_INVALID", "Tài khoản quản trị không hợp lệ.");
    return sendResult(res, await createShipment(shipmentId(req.params.id), creatorId), 201);
  } catch (error) {
    return next(error);
  }
}

export async function listOrderShipments(req, res, next) {
  try {
    return res.json({ success: true, data: await listShipments(shipmentId(req.params.id)) });
  } catch (error) {
    return next(error);
  }
}

export async function getOrderShipment(req, res, next) {
  try {
    return res.json({ success: true, data: await getShipment(shipmentId(req.params.id), shipmentId(req.params.shipmentId)) });
  } catch (error) {
    return next(error);
  }
}

export async function reconcileOrderShipment(req, res, next) {
  try {
    requireEmptyRequest(req);
    const data = await reconcileShipment(shipmentId(req.params.id), shipmentId(req.params.shipmentId));
    return data.trang_thai_xu_ly === "CANCELLED" ? res.json({ success: true, data }) : sendResult(res, data, 200);
  } catch (error) {
    return next(error);
  }
}

export async function cancelOrderShipment(req, res, next) {
  try {
    if (!req.is("application/json") || Object.keys(req.query).length || !req.body || Array.isArray(req.body)
        || typeof req.body !== "object" || Object.keys(req.body).some(key => key !== "cancel_request_id")) {
      throw new ShipmentError(400, "SHIPMENT_INPUT_NOT_ALLOWED", "Chỉ gửi mã yêu cầu hủy trong nội dung JSON.");
    }
    return sendCancelAttempt(res, await cancelShipment(
      shipmentId(req.params.id), shipmentId(req.params.shipmentId), cancelRequestId(req.body.cancel_request_id), cancelAdmin(req),
    ));
  } catch (error) {
    return next(error);
  }
}

export async function getOrderShipmentCancelAttempt(req, res, next) {
  try {
    requireEmptyRequest(req);
    const { shipment, attempt } = await getShipmentCancelAttempt(
      shipmentId(req.params.id), shipmentId(req.params.shipmentId), cancelRequestId(req.params.requestId),
    );
    return res.json({ success: true, data: shipment, cancel_attempt: attempt });
  } catch (error) {
    return next(error);
  }
}

export async function reconcileOrderShipmentCancelAttempt(req, res, next) {
  try {
    requireEmptyRequest(req);
    return sendCancelAttempt(res, await reconcileShipmentCancelAttempt(
      shipmentId(req.params.id), shipmentId(req.params.shipmentId), cancelRequestId(req.params.requestId), cancelAdmin(req),
    ));
  } catch (error) {
    return next(error);
  }
}

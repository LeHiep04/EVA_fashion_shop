
import { isAxiosError } from "axios";
import api from "./api";

import {
  shipmentProcessingStatuses,
  type Shipment,
  type ShipmentApiError,
  type ShipmentApiResponse,
  type ShipmentHistory,
  type CreateShipmentResult,
  type ReconcileShipmentResult,
  type CancelAttempt,
  type CancelShipmentResult,
} from "../types/shipment";

const contractError = {
  kind: "contract",
} satisfies ShipmentApiError;

const decimal = /^\d{1,13}(?:\.\d{1,2})?$/;
const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const codePattern = /^[A-Z][A-Z0-9_]{0,99}$/;
const ghCode = /^[A-Z0-9][A-Z0-9-]{3,49}$/;

const processingStatuses = new Set<string>(
  shipmentProcessingStatuses
);

const inactiveStatuses = new Set([
  "FAILED",
  "CANCELLED",
]);

const waybillRequired = new Set([
  "CREATED",
  "CANCELLING",
  "CANCELLED",
  "CANCEL_UNKNOWN",
]);

const preflightFailures = new Set([
  "GHN_SHIPMENT_PICKUP_UNVERIFIED",
  "GHN_SHIPMENT_ADDRESS_UNVERIFIED",
]);

type ShipmentMutationAction = "create" | "reconcile";

function record(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

export function orderIdentifier(
  value: unknown
): string | null {
  if (
    typeof value === "number" &&
    !Number.isSafeInteger(value)
  ) {
    return null;
  }

  if (
    typeof value !== "string" &&
    typeof value !== "number"
  ) {
    return null;
  }

  const id = String(value);

  return /^[1-9]\d{0,19}$/.test(id) &&
    BigInt(id) <= 18_446_744_073_709_551_615n
    ? id
    : null;
}

function requiredId(value: unknown): string {
  const id = orderIdentifier(value);

  if (!id) {
    throw contractError;
  }

  return id;
}

const code = (value: unknown) =>
  typeof value === "string" &&
  codePattern.test(value)
    ? value
    : undefined;

const timestamp = (value: unknown) =>
  typeof value === "string" &&
  utc.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() ===
    value.replace("Z", ".000Z");

const money = (value: unknown) =>
  typeof value === "string" &&
  decimal.test(value);

function isShipment(
  value: unknown
): value is Shipment {
  if (!record(value)) return false;

  const {
    trang_thai_xu_ly: state,
    ghn_order_code: waybill,
    trang_thai_ghn: ghnStatus,
    cancelled_at: cancelledAt,
  } = value;

  return (
    typeof value.ma_dh === "string" &&
    orderIdentifier(value.ma_dh) !== null &&

    typeof value.ma_van_don === "string" &&
    orderIdentifier(value.ma_van_don) !== null &&

    value.provider === "GHN" &&

    (
      value.environment === "STAGING" ||
      value.environment === "PRODUCTION"
    ) &&

    typeof value.attempt_no === "number" &&
    Number.isSafeInteger(value.attempt_no) &&
    value.attempt_no > 0 &&

    typeof value.ghn_shop_id === "number" &&
    Number.isSafeInteger(value.ghn_shop_id) &&
    value.ghn_shop_id > 0 &&

    typeof value.client_order_code === "string" &&
    /^[A-Za-z0-9_-]{1,50}$/.test(
      value.client_order_code
    ) &&

    (
      waybill === null ||
      (
        typeof waybill === "string" &&
        ghCode.test(waybill)
      )
    ) &&

    typeof state === "string" &&
    processingStatuses.has(state) &&

    value.is_active === (
      inactiveStatuses.has(state) ? 0 : 1
    ) &&

    (
      !waybillRequired.has(state) ||
      waybill !== null
    ) &&

    (
      state !== "FAILED" ||
      waybill === null
    ) &&

    (
      ghnStatus === null ||
      typeof ghnStatus === "string"
    ) &&

    value.payment_type_id === 1 &&
    money(value.cod_amount) &&

    (
      value.phi_van_chuyen_thuc_te === null ||
      money(value.phi_van_chuyen_thuc_te)
    ) &&

    (
      value.last_error_code === null ||
      code(value.last_error_code) !== undefined
    ) &&

    timestamp(value.created_at) &&
    timestamp(value.updated_at) &&

    [
      value.estimated_delivery_at,
      value.last_synced_at,
      value.ghn_created_at,
    ].every(
      (date) => date === null || timestamp(date)
    ) &&

    (
      state === "CANCELLED"
        ? timestamp(cancelledAt) &&
          ghnStatus === "cancel"
        : cancelledAt === null
    )
  );
}

function isSuccess(
  response: unknown
): response is ShipmentApiResponse<unknown> {
  return (
    record(response) &&
    response.success === true &&
    "data" in response
  );
}

// Chuẩn hóa lỗi API và kiểm tra dữ liệu lỗi
// trước khi cho phép hook thay đổi trạng thái.
export function getShipmentApiError(
  error: unknown,
  orderId: string,
  shipmentId?: string
): ShipmentApiError {
  if (error === contractError) {
    return contractError;
  }

  if (!isAxiosError<unknown>(error)) {
    return contractError;
  }

  const { response } = error;

  if (response) {
    if (
      !record(response.data) ||
      response.data.success !== false
    ) {
      return {
        kind: "contract",
        status: response.status,
      };
    }

    const errorCode = code(response.data.code);

    if (
      errorCode &&
      preflightFailures.has(errorCode)
    ) {
      const shipment = response.data.data;

      if (
        !isShipment(shipment) ||
        shipment.ma_dh !== orderId ||
        shipment.trang_thai_xu_ly !== "FAILED" ||
        shipment.last_error_code !== errorCode ||
        (
          shipmentId !== undefined &&
          shipment.ma_van_don !== shipmentId
        )
      ) {
        return {
          kind: "contract",
          status: response.status,
        };
      }
    }

    return {
      kind: "api",
      status: response.status,
      code: errorCode,
    };
  }

  return {
    kind: [
      "ECONNABORTED",
      "ETIMEDOUT",
    ].includes(error.code ?? "")
      ? "timeout"
      : "network",
  };
}

// GET danh sách vận đơn của một đơn hàng.
export async function getOrderShipments(
  orderId: string,
  signal?: AbortSignal
): Promise<ShipmentHistory> {
  const id = requiredId(orderId);

  const { status, data } = await api.get<unknown>(
    `/orders/${id}/shipments`,
    { signal }
  );

  if (
    status !== 200 ||
    !isSuccess(data) ||
    !Array.isArray(data.data)
  ) {
    throw contractError;
  }

  const rows: unknown[] = data.data;

  if (
    !rows.every(
      (row): row is Shipment =>
        isShipment(row) &&
        row.ma_dh === id
    ) ||

    new Set(
      rows.map((row) => row.ma_van_don)
    ).size !== rows.length ||

    new Set(
      rows.map((row) => row.attempt_no)
    ).size !== rows.length ||

    rows.filter(
      (row) => row.is_active === 1
    ).length > 1
  ) {
    throw contractError;
  }

  return [...rows].sort(
    (left, right) =>
      right.attempt_no - left.attempt_no
  );
}

// GET chi tiết một vận đơn đã lưu.
// Không gọi trực tiếp GHN.
export async function getOrderShipment(
  orderId: string,
  shipmentId: string,
  signal?: AbortSignal
): Promise<Shipment> {
  const id = requiredId(orderId);
  const waybillId = requiredId(shipmentId);

  const { status, data } = await api.get<unknown>(
    `/orders/${id}/shipments/${waybillId}`,
    { signal }
  );

  if (
    status !== 200 ||
    !isSuccess(data) ||
    !isShipment(data.data) ||
    data.data.ma_dh !== id ||
    data.data.ma_van_don !== waybillId
  ) {
    throw contractError;
  }

  return data.data;
}

// Xử lý chung các thao tác ghi vận đơn.
// Không tự động retry.
async function mutateShipment<T extends 200 | 201>(
  orderId: string,
  action: ShipmentMutationAction,
  successStatus: T,
  shipmentId?: string
): Promise<
  | {
      status: T;
      data: Shipment;
    }
  | {
      status: 202;
      data: Shipment;
      code: string;
    }
> {
  const id = requiredId(orderId);

  const waybillId =
    action === "create"
      ? undefined
      : requiredId(shipmentId);

  const suffix =
    action === "create"
      ? ""
      : `/${waybillId}/${action}`;

  const { status, data } = await api.post<unknown>(
    `/orders/${id}/shipments${suffix}`,
    {}
  );

  if (
    !isSuccess(data) ||
    !isShipment(data.data) ||
    data.data.ma_dh !== id ||
    (
      waybillId !== undefined &&
      data.data.ma_van_don !== waybillId
    )
  ) {
    throw contractError;
  }

  const shipment = data.data;
  const state = shipment.trang_thai_xu_ly;

  // Kết quả chưa xác định.
  if (status === 202) {
    const pendingCode = code(data.code);

    if (
      !pendingCode ||
      shipment.is_active !== 1
    ) {
      throw contractError;
    }

    return {
      status: 202,
      data: shipment,
      code: pendingCode,
    };
  }

  if (status !== successStatus) {
    throw contractError;
  }

  // Kiểm tra kết quả theo từng nghiệp vụ.
  if (
    action === "create" &&
    (
      state !== "CREATED" ||
      shipment.last_error_code !== null
    )
  ) {
    throw contractError;
  }

  if (
    action === "reconcile" &&
    (
      (state !== "CREATED" && state !== "CANCELLED") ||
      shipment.last_error_code !== null
    )
  ) {
    throw contractError;
  }

  return {
    status: successStatus,
    data: shipment,
  };
}

// POST tạo vận đơn.
export const createOrderShipment = (
  orderId: string
): Promise<CreateShipmentResult> =>
  mutateShipment(
    orderId,
    "create",
    201
  );

// POST đồng bộ hoặc đối soát vận đơn.
export const reconcileOrderShipment = (
  orderId: string,
  shipmentId: string
): Promise<ReconcileShipmentResult> =>
  mutateShipment(
    orderId,
    "reconcile",
    200,
    shipmentId
  );

export const isCancelRequestId = (value: unknown): value is string =>
  typeof value === "string" && value.length === 36
  && /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(value);

const attemptTimestamp = (value: unknown): value is string =>
  typeof value === "string" && /\.\d{6}Z$/.test(value) && timestamp(value.replace(/\.\d{6}Z$/, "Z"));

const notSentCodes = new Set(["CANCEL_REQUEST_FENCED", "GHN_CANCEL_INELIGIBLE", "GHN_CANCEL_PREFLIGHT_UNVERIFIED"]);

function isCancelAttempt(value: unknown, shipmentId: string, requestId: string): value is CancelAttempt {
  if (!record(value) || value.ma_van_don !== shipmentId || value.cancel_request_id !== requestId
      || !attemptTimestamp(value.created_at) || !attemptTimestamp(value.updated_at)) return false;
  const { status, result_code: reason, dispatch_authorized_at: authorized, finished_at: finished, verified_ghn_status: evidence } = value;
  switch (status) {
    case "RESERVED": return authorized === null && finished === null && reason === null && evidence === null;
    case "DISPATCHING": return attemptTimestamp(authorized) && finished === null && reason === null && evidence === null;
    case "UNKNOWN": return attemptTimestamp(authorized) && finished === null && code(reason) !== undefined && evidence === null;
    case "NOT_SENT": return authorized === null && attemptTimestamp(finished)
      && typeof reason === "string" && notSentCodes.has(reason) && evidence === null;
    case "REJECTED": return attemptTimestamp(authorized) && attemptTimestamp(finished) && reason === "GHN_CANCEL_REJECTED"
      && typeof evidence === "string" && /^[a-z][a-z0-9_]{0,49}$/.test(evidence) && evidence !== "cancel";
    case "CANCELLED": return (authorized === null || attemptTimestamp(authorized)) && attemptTimestamp(finished)
      && reason === "GHN_CANCEL_CONFIRMED" && evidence === "cancel";
    default: return false;
  }
}

async function requestCancelAttempt(
  action: "cancel" | "read" | "reconcile",
  orderId: string, shipmentId: string, requestId: string, signal?: AbortSignal,
): Promise<CancelShipmentResult> {
  const id = requiredId(orderId);
  const sid = requiredId(shipmentId);
  if (!isCancelRequestId(requestId)) throw contractError;
  const path = `/orders/${id}/shipments/${sid}`;
  const attemptPath = `${path}/cancel-attempts/${requestId}`;
  const { status, data } = action === "read" ? await api.get<unknown>(attemptPath, { signal })
    : action === "cancel" ? await api.post<unknown>(`${path}/cancel`, { cancel_request_id: requestId })
      : await api.post<unknown>(`${attemptPath}/reconcile`, {});

  const attempt = record(data) ? data.cancel_attempt : undefined;
  if (!isSuccess(data) || !isShipment(data.data)
      || data.data.ma_dh !== id || data.data.ma_van_don !== sid
      || !isCancelAttempt(attempt, sid, requestId)) throw contractError;

  const pending = attempt.finished_at === null;
  if (status !== (action !== "read" && pending ? 202 : 200)
      || (attempt.status === "CANCELLED"
        && (data.data.trang_thai_xu_ly !== "CANCELLED" || data.data.last_error_code !== null))) throw contractError;
  return { data: data.data, attempt };
}

export const cancelOrderShipment = (orderId: string, shipmentId: string, requestId: string) =>
  requestCancelAttempt("cancel", orderId, shipmentId, requestId);

export const getOrderShipmentCancelAttempt = (orderId: string, shipmentId: string, requestId: string, signal?: AbortSignal) =>
  requestCancelAttempt("read", orderId, shipmentId, requestId, signal);

export const reconcileOrderShipmentCancelAttempt = (orderId: string, shipmentId: string, requestId: string) =>
  requestCancelAttempt("reconcile", orderId, shipmentId, requestId);

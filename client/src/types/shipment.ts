
export const shipmentProcessingStatuses = [
  "CREATING",
  "CREATED",
  "FAILED",
  "UNKNOWN",
  "CANCELLING",
  "CANCELLED",
  "CANCEL_UNKNOWN",
] as const;

export type ShipmentProcessingStatus =
  (typeof shipmentProcessingStatuses)[number];

export type ShipmentEnvironment = "STAGING" | "PRODUCTION";

export type GhnStatus = string;

export interface Shipment {
  ma_van_don: string;
  ma_dh: string;
  provider: "GHN";
  attempt_no: number;
  client_order_code: string;
  ghn_order_code: string | null;
  ghn_shop_id: number;
  environment: ShipmentEnvironment;
  trang_thai_xu_ly: ShipmentProcessingStatus;
  trang_thai_ghn: GhnStatus | null;
  is_active: 0 | 1;
  cod_amount: string;
  payment_type_id: 1;
  phi_van_chuyen_thuc_te: string | null;
  last_error_code: string | null;
  estimated_delivery_at: string | null;
  created_at: string;
  updated_at: string;
  ghn_created_at: string | null;
  last_synced_at: string | null;
  cancelled_at: string | null;
}

export type ShipmentHistory = Shipment[];

export type ShipmentApiResponse<T> = {
  success: true;
  data: T;
  code?: string;
};

export type ShipmentApiError = {
  kind: "api" | "timeout" | "network" | "contract";
  status?: number;
  code?: string;
};

export type PendingShipmentResult = {
  status: 202;
  data: Shipment;
  code: string;
};

export type CreateShipmentResult =
  | { status: 201; data: Shipment }
  | PendingShipmentResult;

export type ReconcileShipmentResult =
  | { status: 200; data: Shipment }
  | PendingShipmentResult;

export type CancelAttemptStatus = "RESERVED" | "DISPATCHING" | "NOT_SENT" | "REJECTED" | "UNKNOWN" | "CANCELLED";

export interface CancelAttempt {
  cancel_request_id: string;
  ma_van_don: string;
  status: CancelAttemptStatus;
  result_code: string | null;
  verified_ghn_status: string | null;
  created_at: string;
  updated_at: string;
  dispatch_authorized_at: string | null;
  finished_at: string | null;
}

export interface CancelShipmentResult {
  data: Shipment;
  attempt: CancelAttempt;
}

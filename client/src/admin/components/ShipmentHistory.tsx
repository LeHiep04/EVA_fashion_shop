
import { RotateCw, XCircle } from "lucide-react";

import type {
  Shipment,
  ShipmentHistory as History,
} from "../../types/shipment";

import {
  canCancelShipment,
  canReconcileShipment,
  ghnStatusLabel,
  processingLabels,
  shipmentCodeMessage,
  shipmentDateTime,
  shipmentMoney,
} from "../utils/shipmentPresentation";

const badgeTone = {
  CREATED: "confirmed",
  CREATING: "pending",
  UNKNOWN: "pending",
  FAILED: "failed",
  CANCELLING: "pending",
  CANCELLED: "muted",
  CANCEL_UNKNOWN: "pending",
} as const;

interface Props {
  rows: History;
  disabled: boolean;
  reconciling: boolean;
  cancelling: boolean;
  cancelAllowed: boolean;
  pendingCancelShipmentIds: readonly string[];
  onReconcile: (id: string) => void;
  onCancel: (id: string) => void;
}

// Các trạng thái đã có mã vận đơn GHN thực.
const knownWaybillStatuses = new Set([
  "CREATED",
  "CANCELLING",
  "CANCELLED",
  "CANCEL_UNKNOWN",
]);

function ShipmentDetails({
  row,
}: {
  row: Shipment;
}) {
  const hasKnownWaybill =
    knownWaybillStatuses.has(
      row.trang_thai_xu_ly
    ) && Boolean(row.ghn_order_code);

  const waybill = hasKnownWaybill
    ? row.ghn_order_code
    : null;

  const fields = [
    [
      "Mã vận đơn GHN",
      waybill ?? "Chưa xác định",
    ],
    [
      "Mã tham chiếu EVA",
      row.client_order_code,
    ],
    [
      "Trạng thái giao hàng GHN",
      ghnStatusLabel(
        hasKnownWaybill
          ? row.trang_thai_ghn
          : null
      ),
    ],
    [
      "COD thu hộ",
      shipmentMoney(row.cod_amount),
    ],
    [
      "Cước GHN thực tế",
      shipmentMoney(
        row.phi_van_chuyen_thuc_te
      ),
    ],
    [
      "Dự kiến giao (giờ Việt Nam)",
      shipmentDateTime(
        row.estimated_delivery_at
      ),
    ],
    [
      "Thời điểm tạo",
      shipmentDateTime(row.created_at),
    ],
    [
      "Cập nhật gần nhất",
      shipmentDateTime(row.updated_at),
    ],
    [
      "Đối soát gần nhất",
      shipmentDateTime(row.last_synced_at),
    ],
  ];

  // Chỉ hiển thị thời điểm hủy khi có dữ liệu.
  if (
    row.trang_thai_xu_ly === "CANCELLED" &&
    row.cancelled_at
  ) {
    fields.push([
      "Thời điểm xác nhận hủy",
      shipmentDateTime(row.cancelled_at),
    ]);
  }

  return (
    <dl className="shipment-fields">
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// Xác định nội dung nút theo nghiệp vụ.
function getReconcileLabel(
  row: Shipment,
  isPendingCancel: boolean
) {
  if (
    isPendingCancel ||
    row.trang_thai_xu_ly === "CANCELLING" ||
    row.trang_thai_xu_ly === "CANCEL_UNKNOWN"
  ) {
    return "Đối soát kết quả hủy";
  }

  if (row.trang_thai_xu_ly === "CREATED") {
    return "Đồng bộ trạng thái GHN";
  }

  return "Đối soát vận đơn";
}

export default function ShipmentHistory({
  rows,
  disabled,
  reconciling,
  cancelling,
  cancelAllowed,
  pendingCancelShipmentIds,
  onReconcile,
  onCancel,
}: Props) {
  return (
    <ol
      className="shipment-history"
      aria-label="Lịch sử vận đơn"
    >
      {rows.map(row => {
        const isPendingCancel = pendingCancelShipmentIds.includes(row.ma_van_don);

        const reconcileAllowed =
          isPendingCancel || canReconcileShipment(row);

        const blockedByOtherCancellation =
          pendingCancelShipmentIds.length > 0 &&
          !isPendingCancel;

        const actionLabel =
          getReconcileLabel(
            row,
            isPendingCancel
          );

        return (
          <li
            className="shipment-attempt"
            key={row.ma_van_don}
          >
            <div className="shipment-attempt-header">
              <div>
                <h4>
                  Lần tạo {row.attempt_no}
                </h4>

                <span className="shipment-environment">
                  {row.environment}
                </span>
              </div>

              <span
                className={`shipment-badge ${
                  badgeTone[row.trang_thai_xu_ly]
                }`}
              >
                {
                  processingLabels[
                    row.trang_thai_xu_ly
                  ]
                }
              </span>
            </div>

            <ShipmentDetails row={row} />

            {row.last_error_code && (
              <p className="shipment-note">
                <strong>Lỗi gần nhất</strong>{" "}
                {shipmentCodeMessage(
                  row.last_error_code
                )}
              </p>
            )}

            {isPendingCancel &&
              row.trang_thai_xu_ly !==
                "CANCELLED" && (
                <p
                  className="shipment-feedback warning"
                  role="status"
                >
                  Yêu cầu hủy vận đơn cần được
                  xác minh. Không tạo hoặc hủy
                  lại vận đơn khi kết quả chưa rõ.
                </p>
              )}

            <div className="shipment-attempt-actions">
              {reconcileAllowed && (
                <button
                  type="button"
                  className="shipment-button"
                  disabled={
                    disabled ||
                    blockedByOtherCancellation
                  }
                  aria-label={`${actionLabel} lần tạo ${row.attempt_no}`}
                  onClick={() =>
                    onReconcile(row.ma_van_don)
                  }
                >
                  <RotateCw size={15} />

                  {reconciling
                    ? "Đang xác minh…"
                    : actionLabel}
                </button>
              )}

              {canCancelShipment(row) && (
                <button
                  type="button"
                  className="shipment-danger-button shipment-danger-outline"
                  disabled={
                    disabled ||
                    !cancelAllowed ||
                    cancelling ||
                    pendingCancelShipmentIds.length > 0
                  }
                  aria-label={`Hủy vận đơn GHN lần tạo ${row.attempt_no}`}
                  onClick={() =>
                    onCancel(row.ma_van_don)
                  }
                >
                  <XCircle size={15} />

                  {cancelling
                    ? "Đang hủy…"
                    : "Hủy vận đơn GHN"}
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

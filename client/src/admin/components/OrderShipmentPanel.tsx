
import { useState } from "react";
import { PackageCheck, RefreshCw, Truck } from "lucide-react";

import type { OrderDetail } from "../../types/order";
import type { useOrderShipments } from "../hooks/useOrderShipments";

import {
  canCancelShipment,
  canReconcileShipment,
  getShipmentPayment,
  shipmentFailureBlock,
  shipmentErrorMessage,
  shipmentMoney,
} from "../utils/shipmentPresentation";

import CreateShipmentConfirmModal from "./CreateShipmentConfirmModal";
import CancelShipmentConfirmModal from "./CancelShipmentConfirmModal";
import ShipmentHistory from "./ShipmentHistory";

import "../styles/order-shipments.css";

interface Props {
  order: OrderDetail;
  orderId: string;
  state: ReturnType<typeof useOrderShipments>;
  orderBusy: boolean;
}

function createBlock(
  order: OrderDetail,
  state: Props["state"],
  paymentReason?: string
) {
  if (state.busy) return null;

  if (state.storageUnavailable) {
    return "Trình duyệt chưa cho phép lưu trạng thái chờ xác minh vận đơn.";
  }

  if (state.cancelUncertain) {
    return "Kết quả hủy vận đơn chưa được xác minh. Hãy tải lại lịch sử và đối soát kết quả hủy.";
  }

  if (state.uncertain) {
    return state.rows?.some(canReconcileShipment)
      ? "Kết quả cần xác minh. Hãy chọn Đối soát vận đơn trên lần tạo đang hoạt động."
      : "Kết quả vẫn chưa xác định. Hãy tải lại lịch sử để tìm lần tạo đã gửi.";
  }

  if (!state.rows) {
    return state.error
      ? "Cần tải được lịch sử trước khi tạo vận đơn."
      : null;
  }

  const failureBlock = shipmentFailureBlock(
    state.rows
  );

  if (failureBlock) return failureBlock;

  if (state.rows.some(row => row.is_active === 1)) {
    return "Đơn hàng đang có vận đơn hoạt động.";
  }

  if (
    order.trang_thai !== "CONFIRMED" &&
    order.trang_thai !== "PACKING"
  ) {
    return "Chỉ tạo vận đơn cho đơn đã xác nhận hoặc đang đóng gói.";
  }

  if (
    !order.shipping_address_snapshot ||
    !order.shipping_quote_snapshot
  ) {
    return "Đơn thiếu địa chỉ hoặc báo giá vận chuyển đã chốt.";
  }

  return paymentReason;
}

export default function OrderShipmentPanel({
  order,
  orderId,
  state,
  orderBusy,
}: Props) {
  const [confirmOpen, setConfirmOpen] =
    useState(false);

  const [cancelTarget, setCancelTarget] =
    useState<{
      orderId: string;
      shipmentId: string;
    } | null>(null);

  const payment = getShipmentPayment(order);

  const reason = createBlock(
    order,
    state,
    payment.reason
  );

  const unavailable = [
    "SHIPMENT_DISABLED",
    "SHIPMENT_SCHEMA_NOT_READY",
    "GHN_SHIPMENT_NOT_CONFIGURED",
  ].includes(state.notice?.code ?? "");
  const productionWriteDisabled = state.notice?.code === "GHN_PRODUCTION_WRITE_DISABLED";

  const createAllowed = Boolean(
    state.rows &&
    !state.busy &&
    !reason &&
    !orderBusy &&
    !unavailable &&
    !productionWriteDisabled
  );

  const cancelOrderStatusAllowed = [
    "CONFIRMED",
    "PACKING",
    "SHIPPING",
  ].includes(order.trang_thai);

  const cancelAllowed = Boolean(
    state.rows &&
    !state.loading &&
    !state.error &&
    !state.busy &&
    !state.uncertain &&
    !state.storageUnavailable &&
    !shipmentFailureBlock(state.rows) &&
    !orderBusy &&
    !unavailable &&
    !productionWriteDisabled &&
    cancelOrderStatusAllowed
  );

  const selectedCancelShipment =
    cancelTarget?.orderId === orderId
      ? state.rows?.find(
          row =>
            row.ma_dh === orderId &&
            row.ma_van_don ===
              cancelTarget.shipmentId
        )
      : undefined;

  const cancelConfirmAllowed = Boolean(
    cancelAllowed &&
    selectedCancelShipment &&
    canCancelShipment(selectedCancelShipment)
  );

  return (
    <section
      className="orders-detail-section shipment-panel"
      aria-labelledby="order-shipment-title"
    >
      {/* HEADER */}

      <header className="shipment-header">
        <div className="shipment-heading">
          <span className="shipment-icon">
            <PackageCheck size={21} />
          </span>

          <div>
            <h3 id="order-shipment-title">
              Vận đơn GHN
            </h3>

            <p>Giao Hàng Nhanh</p>
          </div>
        </div>

        <div className="shipment-actions">
          <button
            type="button"
            className="shipment-button"
            disabled={
              state.loading ||
              Boolean(state.busy)
            }
            onClick={state.reload}
          >
            <RefreshCw size={15} />
            Tải lại lịch sử
          </button>

          <button
            type="button"
            className="orders-update-button"
            disabled={!createAllowed}
            onClick={() => setConfirmOpen(true)}
          >
            <Truck size={16} />
            Tạo vận đơn GHN
          </button>
        </div>
      </header>

      {/* SHIPPING COST */}

      <p className="shipment-cost">
        Phí vận chuyển khách trả

        <strong>
          {shipmentMoney(order.phi_van_chuyen)}
        </strong>

        <span>
          {order.shipping_quote_snapshot && <>
            Báo giá GHN {shipmentMoney(order.shipping_quote_snapshot.fee)}
            {order.shipping_quote_snapshot.merchant_subsidy ? <> · Cửa hàng hỗ trợ {shipmentMoney(order.shipping_quote_snapshot.merchant_subsidy)}</> : null}
            {" · "}
          </>}
          Cước thực tế được ghi nhận trên vận đơn.
        </span>
      </p>

      {/* OPERATION STATUS */}

      {state.busy && (
        <p
          className="shipment-feedback"
          role="status"
        >
          {state.busy === "create"
            ? "Đang gửi yêu cầu tạo vận đơn…"
            : state.busy === "cancel"
              ? "Đang gửi yêu cầu hủy vận đơn…"
              : "Đang đồng bộ và xác minh vận đơn…"}
        </p>
      )}

      {/* NOTIFICATION */}

      {state.notice && (
        <p
          className={`shipment-feedback ${state.notice.tone}`}
          role={
            state.notice.tone === "error"
              ? "alert"
              : "status"
          }
        >
          {state.notice.text}
        </p>
      )}

      {reason && (
        <p
          className="shipment-note"
          role={
            state.uncertain
              ? "status"
              : undefined
          }
        >
          {reason}
        </p>
      )}

      {/* LOADING */}

      {state.loading && (
        <p
          className="shipment-note"
          role="status"
        >
          Đang tải lịch sử vận đơn…
        </p>
      )}

      {/* LOAD ERROR */}

      {state.error && (
        <p
          className="shipment-feedback error"
          role="alert"
        >
          Không tải được lịch sử vận đơn.{" "}
          {shipmentErrorMessage(state.error)}
        </p>
      )}

      {/* EMPTY HISTORY */}

      {state.rows?.length === 0 && (
        <p className="shipment-empty">
          Chưa có lần tạo vận đơn nào.
        </p>
      )}

      {state.pendingCancelShipmentIds.filter(id => !state.rows?.some(row => row.ma_van_don === id)).map(id => (
        <button key={id} type="button" className="shipment-button"
          disabled={state.loading || Boolean(state.busy) || orderBusy || state.storageUnavailable}
          onClick={() => void state.run({ type: "reconcile", shipmentId: id })}>
          Đối soát yêu cầu hủy vận đơn #{id}
        </button>
      ))}

      {/* SHIPMENT HISTORY */}

      {state.rows && state.rows.length > 0 && (
        <ShipmentHistory
          rows={state.rows}
          disabled={
            Boolean(state.busy) ||
            orderBusy ||
            state.storageUnavailable ||
            unavailable
          }
          reconciling={
            state.busy === "reconcile"
          }
          cancelling={
            state.busy === "cancel"
          }
          cancelAllowed={cancelAllowed}
          pendingCancelShipmentIds={
            state.pendingCancelShipmentIds
          }
          onReconcile={id => {
            void state.run({
              type: "reconcile",
              shipmentId: id,
            });
          }}
          onCancel={id => {
            if (!cancelAllowed) return;

            const shipment = state.rows?.find(
              row =>
                row.ma_dh === orderId &&
                row.ma_van_don === id
            );

            if (
              !shipment ||
              !canCancelShipment(shipment)
            ) {
              return;
            }

            setCancelTarget({
              orderId,
              shipmentId: id,
            });
          }}
        />
      )}

      {/* CREATE SHIPMENT MODAL */}

      {confirmOpen && (
        <CreateShipmentConfirmModal
          environment={order.shipping_quote_snapshot?.environment}
          orderId={orderId}
          cod={payment.cod}
          allowed={createAllowed}
          busy={state.busy === "create"}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => {
            void state.run({
              type: "create",
            }).then(started => {
              if (started) {
                setConfirmOpen(false);
              }
            });
          }}
        />
      )}

      {/* CANCEL SHIPMENT MODAL */}

      {selectedCancelShipment && (
        <CancelShipmentConfirmModal
          orderId={orderId}
          shipment={selectedCancelShipment}
          allowed={cancelConfirmAllowed}
          busy={state.busy === "cancel"}
          onClose={() => {
            if (state.busy !== "cancel") {
              setCancelTarget(null);
            }
          }}
          onConfirm={() => {
            if (!cancelConfirmAllowed) return;

            const target = {
              orderId,
              shipmentId:
                selectedCancelShipment.ma_van_don,
            };

            void state.run({
              type: "cancel",
              shipmentId: target.shipmentId,
            }).then(started => {
              if (started) {
                setCancelTarget(current =>
                  current?.orderId ===
                    target.orderId &&
                  current.shipmentId ===
                    target.shipmentId
                    ? null
                    : current
                );
              }
            });
          }}
        />
      )}
    </section>
  );
}

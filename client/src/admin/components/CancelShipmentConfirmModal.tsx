
import { useEffect, useRef } from "react";
import { TriangleAlert, X } from "lucide-react";

import type { Shipment } from "../../types/shipment";

import {
  ghnStatusLabel,
  shipmentMoney,
} from "../utils/shipmentPresentation";

interface Props {
  orderId: string;
  shipment: Shipment;
  allowed: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export default function CancelShipmentConfirmModal({
  orderId,
  shipment,
  allowed,
  busy,
  onClose,
  onConfirm,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;

    element?.showModal();

    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="shipment-confirm shipment-cancel-confirm"
      aria-labelledby="shipment-cancel-confirm-title"
      onCancel={event => {
        event.preventDefault();

        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={event => {
          event.preventDefault();

          if (allowed && !busy) {
            onConfirm();
          }
        }}
      >
        <div className="shipment-confirm-header">
          <h3 id="shipment-cancel-confirm-title">
            Xác nhận hủy vận đơn GHN
          </h3>

          <button
            type="button"
            className="orders-close"
            aria-label="Đóng xác nhận hủy vận đơn"
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <dl className="shipment-confirm-data">
          <div>
            <dt>Mã đơn hàng</dt>
            <dd>#{orderId}</dd>
          </div>

          <div>
            <dt>Mã vận đơn GHN</dt>
            <dd>
              {shipment.ghn_order_code ??
                "Chưa xác định"}
            </dd>
          </div>

          <div>
            <dt>Trạng thái GHN</dt>
            <dd>
              {ghnStatusLabel(
                shipment.trang_thai_ghn
              )}
            </dd>
          </div>

          <div>
            <dt>Tiền thu hộ COD</dt>
            <dd>
              {shipmentMoney(
                shipment.cod_amount
              )}
            </dd>
          </div>

          <div>
            <dt>Môi trường</dt>
            <dd>{shipment.environment}</dd>
          </div>
        </dl>

        <div className="shipment-cancel-warning">
          <div className="shipment-cancel-warning-title">
            <TriangleAlert size={18} />

            <strong>
              Lưu ý khi hủy vận đơn
            </strong>
          </div>

          <p>
            Hủy vận đơn GHN không đồng nghĩa
            với hủy đơn hàng EVA.
          </p>

          <p>
            Tồn kho, Voucher, Flash Sale và
            trạng thái thanh toán của đơn hàng
            không thay đổi.
          </p>

          <p>
            Nếu kết quả hủy chưa xác định,
            hãy tải lại lịch sử và đối soát.
            Không gửi lại yêu cầu hủy.
          </p>
        </div>

        <div className="shipment-confirm-actions">
          <button
            type="button"
            className="shipment-button"
            disabled={busy}
            onClick={onClose}
          >
            Quay lại
          </button>

          <button
            type="submit"
            className="shipment-danger-button"
            disabled={!allowed || busy}
          >
            <TriangleAlert size={16} />

            {busy
              ? "Đang hủy vận đơn…"
              : "Xác nhận hủy vận đơn"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

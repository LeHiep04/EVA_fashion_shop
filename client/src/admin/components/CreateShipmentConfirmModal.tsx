import { useEffect, useRef } from "react";
import { Truck, X } from "lucide-react";
import type { ShipmentEnvironment } from "../../types/shipment";
import { shipmentMoney } from "../utils/shipmentPresentation";

interface Props {
  orderId: string;
  environment?: ShipmentEnvironment;
  cod: string | number | null;
  allowed: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export default function CreateShipmentConfirmModal({ orderId, environment, cod, allowed, busy, onClose, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={dialog} className="shipment-confirm" aria-labelledby="shipment-confirm-title" onCancel={event => {
      event.preventDefault();
      onClose();
    }}>
      <form onSubmit={event => {
        event.preventDefault();
        if (allowed && !busy) onConfirm();
      }}>
        <div className="shipment-confirm-header">
          <h3 id="shipment-confirm-title">Xác nhận tạo vận đơn GHN</h3>
          <button type="button" className="orders-close" aria-label="Đóng xác nhận vận đơn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <dl className="shipment-confirm-data">
          <div><dt>Mã đơn hàng</dt><dd>#{orderId}</dd></div>
          <div><dt>Đơn vị vận chuyển</dt><dd>Giao Hàng Nhanh</dd></div>
          {environment && <div><dt>Môi trường báo giá</dt><dd>{environment}</dd></div>}
          <div><dt>COD dự kiến</dt><dd>{shipmentMoney(cod)}</dd></div>
        </dl>
        <p>Cửa hàng thanh toán cước GHN. Nếu kết quả chưa rõ, hãy tải lịch sử và đối soát vận đơn hiện có.</p>
        <div className="shipment-confirm-actions">
          <button type="button" className="shipment-button" onClick={onClose}>{busy ? "Đóng" : "Quay lại"}</button>
          <button type="submit" className="orders-update-button" disabled={!allowed || busy}>
            <Truck size={16} />{busy ? "Đang tạo vận đơn…" : "Xác nhận tạo vận đơn"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

import type { CustomerShipment } from "../../services/orderService";
import { formatShippingEta } from "../../utils/shippingEta";
import { ghnStatusLabel, processingLabels } from "../../admin/utils/shipmentPresentation";

export default function CustomerShipmentInfo({ shipment, available }: { shipment?: CustomerShipment | null; available?: boolean }) {
  if (!shipment) return <p>{available === false ? "Chưa thể tải thông tin vận đơn." : "Chưa có vận đơn."}</p>;
  const awaiting = shipment.state === "UNKNOWN" || shipment.state === "CANCEL_UNKNOWN" || shipment.state === "CANCELLING";
  const eta = shipment.state === "CREATED" && shipment.is_active === 1 ? formatShippingEta(shipment) : null;
  return <div className="order-shipping-info">
    <strong>Giao Hàng Nhanh (GHN)</strong>
    {shipment.code && <span>Mã vận đơn <strong>{shipment.code}</strong></span>}
    <span>{processingLabels[shipment.state] ?? "Trạng thái vận đơn chưa xác định"}</span>
    {shipment.status && <span>{awaiting ? "GHN ghi nhận gần nhất" : "Trạng thái GHN"} · {ghnStatusLabel(shipment.status)}</span>}
    {shipment.last_synced_at && <span>Đồng bộ {new Date(shipment.last_synced_at).toLocaleString("vi-VN", {timeZone:"Asia/Ho_Chi_Minh"})}</span>}
    {eta && <p>Dự kiến giao theo GHN <strong>{eta}</strong></p>}
  </div>;
}

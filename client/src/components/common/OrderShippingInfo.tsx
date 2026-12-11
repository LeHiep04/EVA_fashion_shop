import { formatShippingAddress } from "../../services/checkoutService";
import type { OrderShippingFields } from "../../types/order";
import { formatShippingEta } from "../../utils/shippingEta";

interface Props {
  order: OrderShippingFields;
  showEta?: boolean;
}

export default function OrderShippingInfo({ order, showEta = true }: Props) {
  const address = order.shipping_address_snapshot ?? order;
  const phone = order.shipping_address_snapshot ? order.shipping_address_snapshot.so_dien_thoai : order.sdt_nguoi_nhan;
  const line = formatShippingAddress(address);
  const quote = order.shipping_quote_snapshot;
  const eta = formatShippingEta({
    estimated_delivery_at: order.estimated_delivery_at ?? quote?.estimated_delivery_at,
    estimated_delivery_from: quote?.estimated_delivery_from,
    estimated_delivery_to: quote?.estimated_delivery_to,
  });
  return (
    <div className="order-shipping-info">
      {address.nguoi_nhan && <strong>{address.nguoi_nhan}</strong>}
      {phone && <span>{phone}</span>}
      <p>{line || "Địa chỉ nhận hàng không còn trong hồ sơ."}</p>
      {quote?.provider === "GHN" && <span>Giao Hàng Nhanh (GHN)</span>}
      {showEta && eta && <p>Dự kiến giao <strong>{eta}</strong></p>}
    </div>
  );
}

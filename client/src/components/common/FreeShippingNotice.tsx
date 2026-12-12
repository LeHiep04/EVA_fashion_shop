import { Truck } from "lucide-react";
import { formatShippingMoney, type FreeShippingProgress } from "../../utils/shippingPolicy";
import "../../styles/purchase-pricing.css";

export default function FreeShippingNotice({ remaining }: FreeShippingProgress) {
  return (
    <p className="free-shipping-progress" role="status">
      <Truck size={16} aria-hidden="true" />
      <span>{remaining === 0 ? "Đủ điều kiện miễn phí vận chuyển" :
        <>Còn <strong>{formatShippingMoney(remaining)}</strong> để được miễn phí vận chuyển</>}</span>
    </p>
  );
}

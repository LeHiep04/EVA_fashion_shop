
import { Link, useLocation } from "react-router-dom";
import { CheckCircle2, PackageCheck } from "lucide-react";
import type { CreatedOrder } from "../services/checkoutService";
import { formatShippingEta } from "../utils/shippingEta";

import "../styles/checkout.css";

function OrderSuccess() {
  const location = useLocation();
  const order = location.state?.order as CreatedOrder | undefined;
  const eta = order && formatShippingEta(order);

  return (
    <main className="checkout-page">
      <div className="order-success">
        <div className="order-success-icon">
          <CheckCircle2 size={54} />
        </div>

        <span className="order-success-eyebrow">HOÀN THÀNH ĐƠN HÀNG</span>
        <h1>Đặt hàng thành công<span>!</span></h1>

        <p>
          Cảm ơn bạn đã mua sắm tại EVA. Đơn hàng của bạn đã được ghi nhận.
        </p>

        {order && (
          <div className="order-success-details">
            <div>
              <span>Mã đơn hàng</span>
              <strong>#{order.ma_dh}</strong>
            </div>

            <div>
              <span>Tổng thanh toán</span>
              <strong>
                {Number(order.tong_tien).toLocaleString("vi-VN")}đ
              </strong>
            </div>

            <div>
              <span>Trạng thái</span>
              <strong>Chờ xác nhận</strong>
            </div>
            {eta && <div><span>Dự kiến giao</span><strong>{eta}</strong></div>}
          </div>
        )}

        <div className="order-success-payment">
          <PackageCheck size={20} />
          <span>Phương thức thanh toán: Thanh toán khi nhận hàng (COD)</span>
        </div>

        <div className="order-success-actions">
          <Link to="/products" className="order-success-primary">
            Tiếp tục mua sắm
          </Link>
          <Link to="/" className="order-success-secondary">
            Về trang chủ
          </Link>
        </div>
      </div>
    </main>
  );
}

export default OrderSuccess;

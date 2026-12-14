/**
 * [File]: OrderSuccess.tsx
 * [Khu vực]: Trang Thanh toán
 * [Mô tả]: Trang thông báo đặt hàng thành công kèm mã đơn, mã vận đơn GHN và trạng thái thanh toán
 * [Hàm / Thành phần chính]: OrderSuccess, location, order
 */

import { Link, useLocation } from "react-router-dom";
import { CheckCircle2, PackageCheck } from "lucide-react";
import type { CreatedOrder } from "../services/checkoutService";

import "../styles/checkout.css";

function OrderSuccess() {
  const location = useLocation();
  const order = location.state?.order as CreatedOrder | undefined;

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

            {order.ma_van_don && (
              <div>
                <span>Mã vận đơn GHN</span>
                <strong style={{ color: "#ea580c" }}>{order.ma_van_don}</strong>
              </div>
            )}

            <div>
              <span>Tổng thanh toán</span>
              <strong>
                {Number(order.tong_tien).toLocaleString("vi-VN")}đ
              </strong>
            </div>

            <div>
              <span>Trạng thái</span>
              <strong>
                {order.trang_thai_thanh_toan === "PAID" || order.trang_thai === "CONFIRMED"
                  ? "Đã xác nhận"
                  : "Chờ xác nhận"}
              </strong>
            </div>
          </div>
        )}

        {order?.ma_van_don && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "10px",
              padding: "10px 16px",
              background: "#fff7ed",
              border: "1px solid #ffedd5",
              borderRadius: "8px",
              margin: "15px 0",
              color: "#9a3412",
              fontSize: "14px",
            }}
          >
            <span>🚚 Đơn hàng đang được tạo vận đơn tự động qua <strong>Giao Hàng Nhanh (GHN)</strong>.</span>
          </div>
        )}

        <div className="order-success-payment">
          <PackageCheck size={20} />
          <span>
            Phương thức thanh toán:{" "}
            {order?.phuong_thuc === "BANKING"
              ? order.trang_thai_thanh_toan === "PAID"
                ? "Chuyển khoản ngân hàng (SePay VietQR) — Đã thanh toán"
                : "Chuyển khoản ngân hàng (SePay VietQR) — Chờ thanh toán"
              : "Thanh toán khi nhận hàng (COD)"}
          </span>
        </div>

        <div className="order-success-actions">
          <Link to="/orders" className="order-success-primary">
            Xem đơn hàng của tôi
          </Link>
          <Link to="/products" className="order-success-secondary">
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

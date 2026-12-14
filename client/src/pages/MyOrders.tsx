/**
 * [File]: MyOrders.tsx
 * [Khu vực]: Trang Đơn hàng
 * [Mô tả]: Trang danh sách đơn hàng của tôi kèm nút hủy đơn (PENDING/CONFIRMED)
 * [Hàm / Thành phần chính]: MyOrders, fetchOrders, data, formatDate, handleConfirmCancel, updatedOrders
 */

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, ShoppingBag, XCircle } from "lucide-react";

import {
  cancelMyOrder,
  getMyOrders,
  type MyOrder,
} from "../services/orderService";
import { formatPrice } from "../services/productService";
import CancelOrderModal from "../components/order/CancelOrderModal";

import "../styles/my-orders.css";
import "../styles/order-cancel.css";

const statusLabels: Record<string, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  PACKING: "Đang đóng gói",
  READY_TO_SHIP: "Chờ ĐVVC lấy hàng",
  SHIPPING: "Đang giao hàng",
  COMPLETED: "Đã hoàn thành",
  CANCELLED: "Đã hủy",
};

const paymentLabels: Record<string, string> = {
  COD: "Thanh toán khi nhận hàng",
  BANKING: "Chuyển khoản VietQR (SePay)",
  MOMO: "Ví MoMo",
  VNPAY: "VNPay",
};

function MyOrders() {
  const [orders, setOrders] = useState<MyOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancelTarget, setCancelTarget] = useState<MyOrder | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [successNotice, setSuccessNotice] = useState("");

  useEffect(() => {
    let cancelled = false;

    const fetchOrders = async () => {
      try {
        const data = await getMyOrders();

        if (!cancelled) {
          setOrders(data);
          setError("");
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Không thể tải danh sách đơn hàng."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void fetchOrders();

    return () => {
      cancelled = true;
    };
  }, []);

  const formatDate = (date: string) => {
    return new Date(date).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const handleConfirmCancel = async (reason: string) => {
    if (!cancelTarget) return;

    try {
      setCancelling(true);
      setCancelError("");
      const res = await cancelMyOrder(cancelTarget.ma_dh, reason);
      const updatedOrders = await getMyOrders();
      setOrders(updatedOrders);
      setCancelTarget(null);
      setSuccessNotice(res.message || "Đã hủy đơn hàng thành công.");
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : "Không thể hủy đơn hàng."
      );
    } finally {
      setCancelling(false);
    }
  };

  return (
    <main className="my-orders-page">
      <div className="my-orders-container">
        <div className="my-orders-breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <span>Đơn hàng của tôi</span>
        </div>

        <header className="my-orders-heading">
          <span>ĐƠN HÀNG</span>
          <h1>Đơn hàng của tôi<span>.</span></h1>
          <p>Theo dõi và quản lý các đơn hàng tại EVA.</p>
        </header>

        {successNotice && (
          <div className="order-cancel-success-banner">{successNotice}</div>
        )}

        {loading ? (
          <div className="my-orders-message">Đang tải đơn hàng...</div>
        ) : error ? (
          <div className="my-orders-message error">{error}</div>
        ) : orders.length === 0 ? (
          <div className="my-orders-empty">
            <ShoppingBag size={44} />
            <h2>Bạn chưa có đơn hàng nào</h2>
            <p>Hãy khám phá các sản phẩm mới tại EVA nhé.</p>
            <Link to="/products">Khám phá sản phẩm</Link>
          </div>
        ) : (
          <div className="my-orders-list">
            {orders.map((order) => (
              <article className="my-order-card" key={order.ma_dh}>
                <div className="my-order-top">
                  <div>
                    <span className="my-order-label">MÃ ĐƠN HÀNG</span>
                    <strong>#{order.ma_dh}</strong>
                    {order.ma_van_don && (
                      <span
                        style={{
                          marginLeft: "10px",
                          fontSize: "11px",
                          background: "#fff7ed",
                          color: "#c2410c",
                          border: "1px solid #fed7aa",
                          borderRadius: "4px",
                          padding: "2px 6px",
                          fontWeight: 600,
                        }}
                      >
                        GHN: {order.ma_van_don}
                      </span>
                    )}
                  </div>

                  <span
                    className={`my-order-status status-${order.trang_thai.toLowerCase()}`}
                  >
                    {statusLabels[order.trang_thai] || order.trang_thai}
                  </span>
                </div>

                <div className="my-order-info">
                  <div>
                    <span>Ngày đặt hàng</span>
                    <strong>{formatDate(order.ngay_dat)}</strong>
                  </div>

                  <div>
                    <span>Sản phẩm</span>
                    <strong>
                      {Number(order.tong_so_luong)} sản phẩm
                    </strong>
                  </div>

                  <div>
                    <span>Thanh toán</span>
                    <strong>
                      {(order.phuong_thuc && paymentLabels[order.phuong_thuc]) ||
                        order.phuong_thuc ||
                        "Chưa xác định"}
                    </strong>
                  </div>
                </div>

                <div className="my-order-bottom">
                  <div>
                    <span>Tổng thanh toán</span>
                    <strong>{formatPrice(Number(order.tong_tien))}</strong>
                  </div>

                  <div className="my-order-bottom-actions">
                    {(order.trang_thai === "PENDING" ||
                      order.trang_thai === "CONFIRMED") && (
                      <button
                        type="button"
                        className="order-cancel-btn"
                        onClick={() => {
                          setCancelError("");
                          setCancelTarget(order);
                        }}
                      >
                        <XCircle size={15} />
                        Hủy đơn
                      </button>
                    )}

                    <Link to={`/orders/${order.ma_dh}`}>
                      <Eye size={16} />
                      Xem chi tiết
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {cancelTarget && (
        <CancelOrderModal
          orderId={cancelTarget.ma_dh}
          isPaidOnline={cancelTarget.trang_thai_thanh_toan === "PAID"}
          submitting={cancelling}
          error={cancelError}
          onClose={() => setCancelTarget(null)}
          onConfirm={(reason) => void handleConfirmCancel(reason)}
        />
      )}
    </main>
  );
}

export default MyOrders;

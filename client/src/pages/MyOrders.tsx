
import { Link } from "react-router-dom";
import { Eye, RefreshCw, ShoppingBag } from "lucide-react";

import { getMyOrders } from "../services/orderService";
import { formatPrice } from "../services/productService";
import { useOrderQuery } from "../hooks/useOrderQuery";
import { getOrderStatusLabel } from "../utils/orderStatus";

import "../styles/my-orders.css";

function MyOrders() {
  const { data: orders = [], loading, error, reload } = useOrderQuery(getMyOrders, "Không thể tải danh sách đơn hàng.");

  const formatDate = (date: string) => {
    return new Date(date).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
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
          <button type="button" className="order-query-refresh" onClick={reload} disabled={loading}>
            <RefreshCw size={16} /> {error ? "Thử lại" : "Làm mới"}
          </button>
        </header>

        {loading ? (
          <div className="my-orders-message" role="status">Đang tải đơn hàng...</div>
        ) : error ? (
          <div className="my-orders-message error" role="alert">{error}</div>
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
                  </div>

                  <span
                    className={`my-order-status status-${order.trang_thai.toLowerCase()}`}
                  >
                    {getOrderStatusLabel(order.trang_thai)}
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
                      {order.phuong_thuc === "COD"
                        ? "Thanh toán khi nhận hàng"
                        : order.phuong_thuc || "Chưa xác định"}
                    </strong>
                  </div>
                </div>

                <div className="my-order-bottom">
                  <div>
                    <span>Tổng thanh toán</span>
                    <strong>{formatPrice(Number(order.tong_tien))}</strong>
                  </div>

                  <Link to={`/orders/${order.ma_dh}`}>
                    <Eye size={16} />
                    Xem chi tiết
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

export default MyOrders;

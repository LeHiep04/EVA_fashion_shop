
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, MapPin, Package, CreditCard, RefreshCw } from "lucide-react";

import { getMyOrderById } from "../services/orderService";
import { orderIdentifier } from "../services/shipmentService";
import OrderShippingInfo from "../components/common/OrderShippingInfo";
import { formatPrice } from "../services/productService";
import { useOrderQuery } from "../hooks/useOrderQuery";
import { getOrderPaymentStatusLabel, getOrderStatusLabel, orderProgress } from "../utils/orderStatus";

import "../styles/my-orders.css";
import "../styles/order-detail.css";

function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const orderId = orderIdentifier(id ?? "");
  const loadOrder = useCallback(async (signal: AbortSignal) => {
    if (!orderId) throw new Error("Mã đơn hàng không hợp lệ.");
    return getMyOrderById(orderId, signal);
  }, [orderId]);
  const { data: order, loading, error, reload } = useOrderQuery(loadOrder, "Không thể tải chi tiết đơn hàng.");
  const [activePaymentDeadline, setActivePaymentDeadline] = useState<string | null>(null);
  const paymentDeadline = order?.banking_payable_until;
  useEffect(() => {
    if (!paymentDeadline) return;
    const show = window.setTimeout(() => {
      setActivePaymentDeadline(Date.parse(paymentDeadline) > Date.now() ? paymentDeadline : null);
    }, 0);
    const hide = window.setTimeout(() => setActivePaymentDeadline(null),
      Math.max(0, Date.parse(paymentDeadline) - Date.now()));
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [paymentDeadline]);

  const formatDate = (date: string) =>
    new Date(date).toLocaleString("vi-VN");

  if (loading) {
    return (
      <main className="order-detail-page">
        <div className="order-detail-message" role="status">Đang tải chi tiết đơn hàng...</div>
      </main>
    );
  }

  if (error || !order) {
    return (
      <main className="order-detail-page">
        <div className="order-detail-message error">
          <p role="alert">{error || "Không tìm thấy đơn hàng."}</p>
          {orderId && <button type="button" className="order-query-refresh" onClick={reload}><RefreshCw size={16} /> Thử lại</button>}
          <Link to="/orders">Quay lại đơn hàng</Link>
        </div>
      </main>
    );
  }

  const currentStep = orderProgress.indexOf(order.trang_thai);

  return (
    <main className="order-detail-page">
      <div className="order-detail-container">
        <div className="order-detail-breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <Link to="/orders">Đơn hàng của tôi</Link>
          <span>/</span>
          <span>Chi tiết đơn hàng</span>
        </div>

        <header className="order-detail-heading">
          <Link to="/orders" className="order-detail-back">
            <ArrowLeft size={16} />
            Quay lại đơn hàng
          </Link>

          <span>CHI TIẾT ĐƠN HÀNG</span>
          <h1>Đơn hàng #{order.ma_dh}<span>.</span></h1>
          <p>Đặt hàng lúc {formatDate(order.ngay_dat)}</p>
          <button type="button" className="order-query-refresh" onClick={reload}><RefreshCw size={16} /> Làm mới</button>
        </header>

        <section className="order-detail-card">
          <div className="order-detail-card-heading">
            <Package size={20} />
            <h2>Trạng thái đơn hàng</h2>
          </div>

          {order.trang_thai === "CANCELLED" ? (
            <div className="order-cancelled">
              Đơn hàng đã bị hủy.
            </div>
          ) : (
            <div className="order-timeline">
              {orderProgress.map((step, index) => (
                <div
                  className={`order-timeline-step ${
                    index <= currentStep ? "active" : ""
                  }`}
                  key={step}
                >
                  <span className="order-timeline-dot" />
                  <span>{getOrderStatusLabel(step)}</span>
                </div>
              ))}
            </div>
          )}

          <p className="order-current-status">
            Trạng thái hiện tại:{" "}
            <strong>
              {getOrderStatusLabel(order.trang_thai)}
            </strong>
          </p>
        </section>

        <div className="order-detail-grid">
          <div className="order-detail-main">
            <section className="order-detail-card">
              <div className="order-detail-card-heading">
                <Package size={20} />
                <h2>Sản phẩm đã đặt</h2>
              </div>

              <div className="order-items">
                {order.chi_tiet.map((item) => (
                  <div className="order-item" key={item.ma_bien_the}>
                    <div className="order-item-info">
                      <strong>{item.ten_san_pham}</strong>
                      <span>SKU: {item.sku}</span>
                      <span>
                        Màu: {item.ten_mau} · Size: {item.ten_size}
                      </span>
                      <span>Số lượng: {item.so_luong}</span>
                    </div>

                    <strong>{formatPrice(Number(item.thanh_tien))}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="order-detail-card">
              <div className="order-detail-card-heading">
                <MapPin size={20} />
                <h2>Thông tin giao hàng</h2>
              </div>

              <OrderShippingInfo order={order} />
            </section>
          </div>

          <aside className="order-detail-sidebar">
            <section className="order-detail-card">
              <div className="order-detail-card-heading">
                <CreditCard size={20} />
                <h2>Thanh toán</h2>
              </div>

              <div className="order-payment-row">
                <span>Phương thức</span>
                <strong>
                  {order.phuong_thuc === "COD"
                    ? "Thanh toán khi nhận hàng"
                    : order.phuong_thuc === "BANKING" ? "Chuyển khoản ngân hàng" : order.phuong_thuc || "Chưa xác định"}
                </strong>
              </div>

              <div className="order-payment-row">
                <span>Trạng thái</span>
                <strong>
                  {getOrderPaymentStatusLabel(order) ?? "Chưa xác định"}
                </strong>
              </div>
              {order.phuong_thuc === "BANKING" && order.trang_thai === "PENDING"
                && order.trang_thai_thanh_toan === "PENDING" && paymentDeadline
                && paymentDeadline === activePaymentDeadline && (
                  <Link to={`/checkout/sepay/${orderId}`}>Mở trang thanh toán VietQR</Link>
                )}

              <div className="order-payment-row">
                <span>Tạm tính</span>
                <strong>{formatPrice(Number(order.tam_tinh))}</strong>
              </div>

              <div className="order-payment-row">
                <span>Giảm giá</span>
                <strong>-{formatPrice(Number(order.tien_giam))}</strong>
              </div>

              <div className="order-payment-row">
                <span>Phí vận chuyển</span>
                <strong>{formatPrice(Number(order.phi_van_chuyen))}</strong>
              </div>

              <div className="order-payment-total">
                <span>Tổng thanh toán</span>
                <strong>{formatPrice(Number(order.tong_tien))}</strong>
              </div>
            </section>

            {order.ghi_chu && (
              <section className="order-detail-card">
                <h2>Ghi chú đơn hàng</h2>
                <p>{order.ghi_chu}</p>
              </section>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}

export default OrderDetail;

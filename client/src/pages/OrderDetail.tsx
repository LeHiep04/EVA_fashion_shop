
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, MapPin, Package, CreditCard, RefreshCw, Truck } from "lucide-react";

import { getMyOrderById } from "../services/orderService";
import { orderIdentifier } from "../services/shipmentService";
import OrderShippingInfo from "../components/common/OrderShippingInfo";
import CustomerShipmentInfo from "../components/order/CustomerShipmentInfo";
import CancelOrderModal from "../components/order/CancelOrderModal";
import { formatPrice } from "../services/productService";
import { useOrderQuery } from "../hooks/useOrderQuery";
import { getOrderPaymentStatusLabel, getOrderStatusLabel, orderProgress } from "../utils/orderStatus";

import "../styles/my-orders.css";
import "../styles/order-detail.css";

const bankingLabels: Record<string,string> = {
  PAYABLE: "Chờ chuyển khoản", EXPIRING: "Đã hết thời gian chuyển khoản", EXPIRED: "Yêu cầu thanh toán đã hết hạn",
  PAID: "Đã xác minh thanh toán", CANCELLED: "Yêu cầu thanh toán đã hủy",
  UNDER_REVIEW: "Giao dịch đang được đối soát", PAYMENT_UNAVAILABLE: "Chưa thể xác minh thanh toán",
};

function OrderDetail() {
  const { id } = useParams<{ id: string }>();
  const orderId = orderIdentifier(id ?? "");
  const loadOrder = useCallback(async (signal: AbortSignal) => {
    if (!orderId) throw new Error("Mã đơn hàng không hợp lệ.");
    return getMyOrderById(orderId, signal);
  }, [orderId]);
  const { data: order, loading, error, reload } = useOrderQuery(loadOrder, "Không thể tải chi tiết đơn hàng.");
  const [paymentWindow,setPaymentWindow] = useState<{ deadline: string; expired: boolean } | null>(null);
  const [cancelId,setCancelId] = useState<string | null>(null);
  const paymentDeadline = order?.banking_payable_until;
  const paymentServerTime = order?.banking_server_time;
  useEffect(() => {
    if (!paymentDeadline) return;
    const duration = Date.parse(paymentDeadline) - (paymentServerTime ? Date.parse(paymentServerTime) : Date.now());
    const show = window.setTimeout(() => {
      setPaymentWindow({deadline:paymentDeadline,expired:duration <= 0});
    }, 0);
    const hide = window.setTimeout(() => setPaymentWindow({deadline:paymentDeadline,expired:true}),
      Math.max(0, duration));
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [paymentDeadline,paymentServerTime]);

  const formatDate = (date: string) =>
    new Date(date).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"});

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
  const currentWindow = paymentWindow?.deadline === paymentDeadline ? paymentWindow : null;
  const bankingStatus = currentWindow?.expired && order.banking_status === "PAYABLE" ? "EXPIRING" : order.banking_status;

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
            <ol className="order-timeline" aria-label="Tiến trình đơn hàng">
              {orderProgress.map((step, index) => (
                <li
                  className={`order-timeline-step ${
                    index <= currentStep ? "active" : ""
                  }`}
                  key={step}
                  aria-current={index === currentStep ? "step" : undefined}
                >
                  <span className="order-timeline-dot" />
                  <span>{getOrderStatusLabel(step)}</span>
                </li>
              ))}
            </ol>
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
                      {(item.ten_mau || item.ten_size) && <span>Biến thể hiện tại: {[item.ten_mau,item.ten_size].filter(Boolean).join(" · ")}</span>}
                      <span>{item.so_luong} × {formatPrice(Number(item.don_gia))}</span>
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

              <OrderShippingInfo order={order} showEta={!(order.shipment?.state === "CREATED" &&
                order.shipment.is_active === 1 && order.shipment.estimated_delivery_at)} />
            </section>
            <section className="order-detail-card">
              <div className="order-detail-card-heading"><Truck size={20} /><h2>Vận đơn</h2></div>
              <CustomerShipmentInfo shipment={order.shipment} available={order.tracking_available} />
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
                  {order.phuong_thuc === "BANKING" ? bankingLabels[bankingStatus ?? ""] ?? "Chưa thể xác minh thanh toán"
                    : getOrderPaymentStatusLabel(order) ?? "Chưa xác định"}
                </strong>
              </div>
              {order.phuong_thuc === "BANKING" && order.trang_thai === "PENDING"
                && order.trang_thai_thanh_toan === "PENDING" && paymentDeadline
                && currentWindow && !currentWindow.expired && (
                  <Link className="order-query-refresh order-vietqr-link" to={`/checkout/sepay/${orderId}`}>Mở trang thanh toán VietQR</Link>
                )}

              <div className="order-payment-row">
                <span>Tạm tính</span>
                <strong>{formatPrice(Number(order.tam_tinh))}</strong>
              </div>

              <div className="order-payment-row">
                <span>Giảm giá</span>
                <strong>{Number(order.tien_giam) > 0 ? "-" : ""}{formatPrice(Number(order.tien_giam))}</strong>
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

            {order.can_cancel && orderId && <button type="button" className="order-query-refresh customer-cancel-trigger" onClick={() => setCancelId(orderId)}>Hủy đơn hàng</button>}

            {order.ghi_chu && (
              <section className="order-detail-card">
                <h2>Ghi chú đơn hàng</h2>
                <p>{order.ghi_chu}</p>
              </section>
            )}
          </aside>
        </div>
        {cancelId && cancelId === orderId && <CancelOrderModal id={cancelId} onClose={() => setCancelId(null)}
          onCancelled={() => {setCancelId(null); reload();}} />}
      </div>
    </main>
  );
}

export default OrderDetail;

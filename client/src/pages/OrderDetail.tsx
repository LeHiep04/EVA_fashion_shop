/**
 * [File]: OrderDetail.tsx
 * [Khu vực]: Trang Đơn hàng
 * [Mô tả]: Trang chi tiết đơn hàng: timeline 6 bước GHN, danh sách món, thanh toán và hủy đơn hoàn tiền
 * [Hàm / Thành phần chính]: trackingSteps, OrderDetail, fetchOrder, data, formatDate, currentStepIndex, currentStepNum, expectedDate
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  MapPin,
  Package,
  CreditCard,
  Truck,
  CheckCircle2,
  Clock,
  XCircle,
} from "lucide-react";

import {
  cancelMyOrder,
  getMyOrderById,
  type OrderDetail as OrderDetailType,
} from "../services/orderService";

import { formatPrice } from "../services/productService";
import CancelOrderModal from "../components/order/CancelOrderModal";

import "../styles/order-detail.css";
import "../styles/order-cancel.css";

const statusLabels: Record<string, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  PACKING: "Đang đóng gói",
  READY_TO_SHIP: "Chờ ĐVVC lấy hàng",
  SHIPPING: "Đang giao hàng",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
};

const statusDescriptions: Record<string, string> = {
  PENDING: "Đơn hàng đã được tạo và đang chờ cửa hàng xác nhận.",
  CONFIRMED: "Cửa hàng đã xác nhận đơn hàng và chuẩn bị chuyển sang kho đóng gói.",
  PACKING: "Nhân viên kho đang kiểm tra sản phẩm và đóng gói cẩn thận.",
  READY_TO_SHIP:
    "Đơn hàng đã đóng gói hoàn tất, đang chờ đơn vị vận chuyển (GHN) đến lấy hàng.",
  SHIPPING: "Đơn vị vận chuyển đã lấy hàng và đang trên đường giao đến bạn.",
  COMPLETED: "Đơn hàng đã được giao thành công. Cảm ơn bạn đã mua sắm tại EVA!",
  CANCELLED: "Đơn hàng đã bị hủy.",
};

const trackingSteps = [
  { key: "PENDING", step: 1, label: "Chờ xác nhận" },
  { key: "CONFIRMED", step: 2, label: "Đã xác nhận" },
  { key: "PACKING", step: 3, label: "Đang đóng gói" },
  { key: "READY_TO_SHIP", step: 4, label: "Chờ ĐVVC lấy hàng" },
  { key: "SHIPPING", step: 5, label: "Đang giao hàng" },
  { key: "COMPLETED", step: 6, label: "Hoàn thành" },
];

const paymentMethodLabels: Record<string, string> = {
  COD: "Thanh toán khi nhận hàng (COD)",
  BANKING: "Chuyển khoản VietQR (SePay)",
  MOMO: "Ví MoMo",
  VNPAY: "VNPay",
};

const paymentStatusLabels: Record<string, string> = {
  PENDING: "Chờ thanh toán",
  PAID: "Đã thanh toán",
  FAILED: "Thanh toán thất bại",
  REFUNDED: "Đã hoàn tiền",
};

function OrderDetail() {
  const { id } = useParams<{ id: string }>();

  const [order, setOrder] = useState<OrderDetailType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [cancelSuccessMsg, setCancelSuccessMsg] = useState("");

  useEffect(() => {
    let cancelled = false;

    const fetchOrder = async () => {
      try {
        const data = await getMyOrderById(Number(id));

        if (!cancelled) {
          setOrder(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Không thể tải chi tiết đơn hàng."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    if (!id || !Number.isSafeInteger(Number(id)) || Number(id) <= 0) {
      void Promise.resolve().then(() => {
        if (!cancelled) {
          setError("Mã đơn hàng không hợp lệ.");
          setLoading(false);
        }
      });
    } else {
      void fetchOrder();
    }

    return () => {
      cancelled = true;
    };
  }, [id]);

  const formatDate = (date: string) =>
    new Date(date).toLocaleString("vi-VN");

  if (loading) {
    return (
      <main className="order-detail-page">
        <div className="order-detail-message">Đang tải chi tiết đơn hàng...</div>
      </main>
    );
  }

  if (error || !order) {
    return (
      <main className="order-detail-page">
        <div className="order-detail-message error">
          {error || "Không tìm thấy đơn hàng."}
          <Link to="/orders">Quay lại đơn hàng</Link>
        </div>
      </main>
    );
  }

  const currentStepIndex = trackingSteps.findIndex(
    (step) => step.key === order.trang_thai
  );
  const currentStepNum = currentStepIndex >= 0 ? currentStepIndex + 1 : 0;
  const expectedDate = order.ghn_tracking?.leadtime || order.ngay_giao_du_kien;
  const canCancelOrder =
    order.trang_thai === "PENDING" || order.trang_thai === "CONFIRMED";

  const handleConfirmCancel = async (reason: string) => {
    try {
      setCancelling(true);
      setCancelError("");
      const res = await cancelMyOrder(order.ma_dh, reason);
      const refreshed = await getMyOrderById(order.ma_dh);
      setOrder(refreshed);
      setShowCancelModal(false);
      setCancelSuccessMsg(res.message || "Đã hủy đơn hàng thành công.");
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : "Không thể hủy đơn hàng."
      );
    } finally {
      setCancelling(false);
    }
  };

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
          <h1>
            Đơn hàng #{order.ma_dh}
            <span>.</span>
          </h1>
          <p>Đặt hàng lúc {formatDate(order.ngay_dat)}</p>
        </header>

        {cancelSuccessMsg && (
          <div className="order-cancel-success-banner">{cancelSuccessMsg}</div>
        )}

        {/* Thanh tiến trình theo dõi vận chuyển đồng bộ theo Admin */}
        <section className="order-detail-card ghn-tracking-card">
          <div className="ghn-tracking-header">
            <div className="ghn-header-left">
              <Truck size={22} className="ghn-truck-icon" />
              <div>
                <h2>Theo dõi vận chuyển & Trạng thái đơn hàng</h2>
                <span className="ghn-env-tag">
                  Đơn vị vận chuyển: Giao Hàng Nhanh (GHN)
                </span>
              </div>
            </div>

            {order.ma_van_don && (
              <div className="ghn-waybill-badge">
                <span>MÃ VẬN ĐƠN:</span>
                <strong>{order.ma_van_don}</strong>
              </div>
            )}
          </div>

          {order.trang_thai === "CANCELLED" ? (
            <div className="order-cancelled order-cancelled-banner">
              <XCircle size={18} />
              <span>Đơn hàng này đã bị hủy.</span>
            </div>
          ) : (
            <div className="ghn-timeline ghn-timeline-6">
              {trackingSteps.map((item) => {
                const isPassed = item.step <= currentStepNum;
                const isCurrent = item.step === currentStepNum;

                return (
                  <div
                    className={`ghn-step ${isPassed ? "completed" : ""} ${
                      isCurrent ? "current" : ""
                    }`}
                    key={item.key}
                  >
                    <div className="ghn-step-icon-wrap">
                      {isPassed ? (
                        <CheckCircle2 size={17} />
                      ) : (
                        <span className="ghn-step-num">{item.step}</span>
                      )}
                    </div>
                    <span className="ghn-step-label">{item.label}</span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="ghn-tracking-footer">
            <div className="ghn-status-summary">
              <div>
                <span>Trạng thái hiện tại:</span>{" "}
                <strong className="ghn-status-text">
                  {statusLabels[order.trang_thai] || order.trang_thai}
                </strong>
              </div>
              {statusDescriptions[order.trang_thai] && (
                <p className="ghn-status-desc">
                  {statusDescriptions[order.trang_thai]}
                </p>
              )}
            </div>

            {expectedDate && order.trang_thai !== "CANCELLED" && (
              <div className="ghn-leadtime">
                <Clock size={15} />
                <span>
                  Dự kiến giao:{" "}
                  <strong>
                    {new Date(expectedDate).toLocaleDateString("vi-VN", {
                      weekday: "long",
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                    })}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {canCancelOrder && (
            <div className="order-detail-cancel-box">
              <p className="order-detail-cancel-hint">
                Bạn có thể tự hủy đơn hàng trước khi cửa hàng bắt đầu đóng gói.
              </p>
              <button
                type="button"
                className="order-cancel-btn"
                onClick={() => {
                  setCancelError("");
                  setShowCancelModal(true);
                }}
              >
                <XCircle size={15} />
                Hủy đơn hàng
              </button>
            </div>
          )}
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

              <div className="order-shipping-info">
                <strong>{order.nguoi_nhan}</strong>
                <span>{order.sdt_nguoi_nhan}</span>
                <p>
                  {order.dia_chi_chi_tiet}, {order.phuong_xa},{" "}
                  {order.quan_huyen}, {order.tinh_thanh}
                </p>
              </div>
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
                  {(order.phuong_thuc &&
                    paymentMethodLabels[order.phuong_thuc]) ||
                    order.phuong_thuc ||
                    "Chưa xác định"}
                </strong>
              </div>

              <div className="order-payment-row">
                <span>Trạng thái</span>
                <strong>
                  {(order.trang_thai_thanh_toan &&
                    paymentStatusLabels[order.trang_thai_thanh_toan]) ||
                    order.trang_thai_thanh_toan ||
                    "Chưa xác định"}
                </strong>
              </div>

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
                <p style={{ whiteSpace: "pre-line" }}>{order.ghi_chu}</p>
              </section>
            )}
          </aside>
        </div>
      </div>

      {showCancelModal && (
        <CancelOrderModal
          orderId={order.ma_dh}
          isPaidOnline={order.trang_thai_thanh_toan === "PAID"}
          submitting={cancelling}
          error={cancelError}
          onClose={() => setShowCancelModal(false)}
          onConfirm={(reason) => void handleConfirmCancel(reason)}
        />
      )}
    </main>
  );
}

export default OrderDetail;

/**
 * [File]: SepayPayment.tsx
 * [Khu vực]: Trang Thanh toán
 * [Mô tả]: Trang thanh toán VietQR SePay: hiển thị mã QR, đếm ngược 15 phút và polling trạng thái mỗi 3s
 * [Hàm / Thành phần chính]: PAYMENT_TIMEOUT_SECONDS, formatCountdown, SepayPayment, location, navigate, initialOrder, orderId, checkStatus
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  QrCode,
  RefreshCw,
} from "lucide-react";
import {
  getOrderPaymentStatus,
  type CreatedOrder,
} from "../services/checkoutService";
import "../styles/checkout.css";

const PAYMENT_TIMEOUT_SECONDS = 15 * 60;

function formatCountdown(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function SepayPayment() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const initialOrder = (location.state as { order?: CreatedOrder } | null)?.order;
  const orderId = Number(id || initialOrder?.ma_dh);

  const [order, setOrder] = useState<CreatedOrder | null>(initialOrder || null);
  const [loading, setLoading] = useState(!initialOrder);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [copiedField, setCopiedField] = useState<string>("");
  const [remainingSeconds, setRemainingSeconds] = useState(PAYMENT_TIMEOUT_SECONDS);

  const checkStatus = useCallback(
    async (manual = false) => {
      if (!Number.isSafeInteger(orderId) || orderId <= 0) return;

      try {
        if (manual) setChecking(true);
        const latest = await getOrderPaymentStatus(orderId);
        setOrder(latest);
        setError("");

        if (latest.trang_thai_thanh_toan === "PAID") {
          setTimeout(() => {
            navigate("/checkout/success", {
              replace: true,
              state: { order: latest },
            });
          }, 1200);
        }
      } catch (err) {
        if (manual || !order) {
          setError(
            err instanceof Error
              ? err.message
              : "Không thể kiểm tra trạng thái thanh toán."
          );
        }
      } finally {
        setLoading(false);
        if (manual) setChecking(false);
      }
    },
    [navigate, order, orderId]
  );

  // Tải thông tin ban đầu nếu người dùng F5 lại trang
  useEffect(() => {
    if (!Number.isSafeInteger(orderId) || orderId <= 0) return;
    let active = true;

    getOrderPaymentStatus(orderId)
      .then((latest) => {
        if (!active) return;
        setOrder(latest);
        setError("");
        if (latest.trang_thai_thanh_toan === "PAID") {
          setTimeout(() => {
            navigate("/checkout/success", {
              replace: true,
              state: { order: latest },
            });
          }, 1200);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể kiểm tra trạng thái thanh toán."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [navigate, orderId]);

  // Tự động kiểm tra trạng thái thanh toán mỗi 3 giây
  useEffect(() => {
    if (!orderId || order?.trang_thai_thanh_toan === "PAID") return;

    const interval = window.setInterval(() => {
      void checkStatus(false);
    }, 3000);

    return () => window.clearInterval(interval);
  }, [checkStatus, order?.trang_thai_thanh_toan, orderId]);

  // Đồng hồ đếm ngược 15 phút
  useEffect(() => {
    if (order?.trang_thai_thanh_toan === "PAID") return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [order?.trang_thai_thanh_toan]);

  const handleCopy = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(""), 1800);
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard
    }
  };

  if (loading) {
    return (
      <main className="checkout-page">
        <div className="checkout-loading">Đang khởi tạo mã QR thanh toán SePay...</div>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="checkout-page">
        <div className="checkout-empty">
          <h2>Không tìm thấy đơn hàng thanh toán</h2>
          <p>{error || "Mã đơn hàng không hợp lệ hoặc bạn không có quyền truy cập."}</p>
          <Link to="/orders" className="checkout-primary-link">
            Xem đơn hàng của tôi
          </Link>
        </div>
      </main>
    );
  }

  const sepay = order.sepay;
  const isPaid = order.trang_thai_thanh_toan === "PAID";

  return (
    <main className="checkout-page">
      <div className="checkout-container">
        <div className="sepay-page-card">
          <div className="sepay-page-header">
            <div>
              <span className="order-success-eyebrow">THANH TOÁN VIETQR · SEPAY</span>
              <h1>
                Thanh toán đơn hàng <span>#{order.ma_dh}</span>
              </h1>
              <p>
                Quét mã QR bằng ứng dụng ngân hàng để thanh toán nhanh chóng. Đơn hàng sẽ tự động xác nhận ngay khi tiền về.
              </p>
            </div>

            {!isPaid && (
              <div className="sepay-countdown">
                <Clock size={16} />
                <span>Còn lại: {formatCountdown(remainingSeconds)}</span>
              </div>
            )}
          </div>

          {error && <div className="checkout-error">{error}</div>}

          {isPaid ? (
            <div className="sepay-paid-banner">
              <CheckCircle2 size={46} />
              <h2>Thanh toán thành công!</h2>
              <p>
                Hệ thống SePay đã xác nhận thanh toán cho đơn hàng #{order.ma_dh}. Đang chuyển tới trang xác nhận...
              </p>
              <Link
                to="/checkout/success"
                state={{ order }}
                className="order-success-primary"
              >
                Xem chi tiết đơn hàng ngay
              </Link>
            </div>
          ) : (
            <div className="sepay-content-grid">
              {/* Cột trái: Mã QR */}
              <div className="sepay-qr-panel">
                <div className="sepay-qr-title">
                  <QrCode size={18} />
                  <span>Quét mã VietQR bằng App Ngân hàng</span>
                </div>

                {sepay?.configured && sepay.qrUrl ? (
                  <div className="sepay-qr-box">
                    <img
                      src={sepay.qrUrl}
                      alt={`Mã VietQR thanh toán đơn hàng #${order.ma_dh}`}
                    />
                  </div>
                ) : (
                  <div className="sepay-unconfigured-box">
                    <AlertTriangle size={28} />
                    <strong>Chưa cấu hình tài khoản ngân hàng SePay</strong>
                    <p>
                      Vui lòng bổ sung <code>SEPAY_BANK_CODE</code>,{" "}
                      <code>SEPAY_ACCOUNT_NUMBER</code>, <code>SEPAY_ACCOUNT_NAME</code> và{" "}
                      <code>SEPAY_WEBHOOK_API_KEY</code> trong file <code>server/.env</code> rồi khởi động lại server.
                    </p>
                  </div>
                )}

                <div className="sepay-waiting-indicator">
                  <Loader2 size={16} className="sepay-spin" />
                  <span>Đang chờ hệ thống SePay xác nhận tự động...</span>
                </div>
              </div>

              {/* Cột phải: Thông tin chuyển khoản thủ công */}
              <div className="sepay-info-panel">
                <h3>Thông tin chuyển khoản thủ công</h3>

                <div className="sepay-info-rows">
                  <div className="sepay-info-row">
                    <span>Ngân hàng</span>
                    <strong>{sepay?.bankCode || "Chưa cấu hình"}</strong>
                  </div>

                  <div className="sepay-info-row">
                    <span>Chủ tài khoản</span>
                    <strong>{sepay?.accountName || "EVA FASHION SHOP"}</strong>
                  </div>

                  <div className="sepay-info-row">
                    <span>Số tài khoản</span>
                    <div className="sepay-copy-val">
                      <strong>{sepay?.accountNumber || "Chưa cấu hình"}</strong>
                      {sepay?.accountNumber && (
                        <button
                          type="button"
                          className="sepay-copy-btn"
                          onClick={() => handleCopy("acc", sepay.accountNumber)}
                        >
                          {copiedField === "acc" ? <Check size={14} /> : <Copy size={14} />}
                          {copiedField === "acc" ? "Đã chép" : "Chép"}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="sepay-info-row">
                    <span>Số tiền cần chuyển</span>
                    <div className="sepay-copy-val">
                      <strong className="sepay-amount">
                        {Number(order.tong_tien).toLocaleString("vi-VN")}đ
                      </strong>
                      <button
                        type="button"
                        className="sepay-copy-btn"
                        onClick={() =>
                          handleCopy("amount", String(Math.round(Number(order.tong_tien))))
                        }
                      >
                        {copiedField === "amount" ? <Check size={14} /> : <Copy size={14} />}
                        {copiedField === "amount" ? "Đã chép" : "Chép"}
                      </button>
                    </div>
                  </div>

                  <div className="sepay-info-row highlight">
                    <span>Nội dung chuyển khoản (Bắt buộc)</span>
                    <div className="sepay-copy-val">
                      <strong className="sepay-code">
                        {sepay?.transferContent || `EVA${order.ma_dh}`}
                      </strong>
                      <button
                        type="button"
                        className="sepay-copy-btn"
                        onClick={() =>
                          handleCopy("des", sepay?.transferContent || `EVA${order.ma_dh}`)
                        }
                      >
                        {copiedField === "des" ? <Check size={14} /> : <Copy size={14} />}
                        {copiedField === "des" ? "Đã chép" : "Chép"}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="sepay-note-box">
                  <strong>Lưu ý quan trọng:</strong> Vui lòng giữ nguyên chính xác{" "}
                  <strong>Số tiền</strong> và <strong>Nội dung chuyển khoản</strong> để SePay tự động kích hoạt đơn hàng ngay lập tức.
                </div>

                <div className="sepay-actions">
                  <button
                    type="button"
                    className="order-success-primary"
                    disabled={checking}
                    onClick={() => void checkStatus(true)}
                  >
                    <RefreshCw size={16} className={checking ? "sepay-spin" : ""} />
                    {checking ? "Đang kiểm tra..." : "Tôi đã chuyển khoản — Kiểm tra ngay"}
                  </button>

                  <Link to="/orders" className="order-success-secondary">
                    Xem đơn hàng của tôi
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

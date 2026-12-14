/**
 * [File]: CancelOrderModal.tsx
 * [Khu vực]: Component Đơn hàng
 * [Mô tả]: Modal xác nhận hủy đơn hàng; bắt buộc nhập STK hoàn tiền nếu đơn đã thanh toán SePay
 * [Hàm / Thành phần chính]: PRESET_REASONS, CancelOrderModal, handleSubmit, baseReason, finalReason
 */
import { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import "../../styles/order-cancel.css";

interface CancelOrderModalProps {
  orderId: number;
  isPaidOnline?: boolean;
  submitting: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

const PRESET_REASONS = [
  "Đổi ý, không muốn mua nữa",
  "Muốn thay đổi kích thước (size) hoặc màu sắc",
  "Đặt nhầm địa chỉ hoặc số điện thoại nhận hàng",
  "Muốn áp dụng thêm mã giảm giá / đặt lại đơn khác",
  "Lý do khác",
];

export default function CancelOrderModal({
  orderId,
  isPaidOnline = false,
  submitting,
  error,
  onClose,
  onConfirm,
}: CancelOrderModalProps) {
  const [selectedReason, setSelectedReason] = useState(PRESET_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [refundBankInfo, setRefundBankInfo] = useState("");

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const baseReason =
      selectedReason === "Lý do khác"
        ? customReason.trim() || "Khách hàng yêu cầu hủy"
        : selectedReason;
    const finalReason =
      isPaidOnline && refundBankInfo.trim()
        ? `${baseReason} | STK hoàn tiền: ${refundBankInfo.trim()}`
        : baseReason;
    onConfirm(finalReason);
  };

  return (
    <div
      className="cancel-order-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-order-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="cancel-order-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cancel-order-header">
          <div>
            <span className="cancel-order-eyebrow">XÁC NHẬN HỦY ĐƠN</span>
            <h3 id="cancel-order-title">Hủy đơn hàng #{orderId}</h3>
          </div>
          <button
            type="button"
            className="cancel-order-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="cancel-order-body">
          {isPaidOnline && (
            <div className="cancel-order-notice">
              <AlertTriangle size={16} />
              <span>
                Đơn hàng này đã thanh toán online. Vui lòng nhập thông tin tài
                khoản bên dưới để cửa hàng hoàn tiền lại cho bạn.
              </span>
            </div>
          )}

          {isPaidOnline && (
            <div style={{ marginBottom: "14px" }}>
              <label
                htmlFor="refund-bank-info"
                className="cancel-order-label"
                style={{ display: "block", marginBottom: "6px" }}
              >
                Thông tin nhận hoàn tiền (Ngân hàng - STK - Chủ TK) *
              </label>
              <input
                id="refund-bank-info"
                type="text"
                className="cancel-reason-textarea"
                style={{ minHeight: "40px", padding: "8px 12px" }}
                placeholder="Ví dụ: MB Bank - 0123456789 - NGUYEN VAN A"
                value={refundBankInfo}
                onChange={(event) => setRefundBankInfo(event.target.value)}
                disabled={submitting}
                required
                maxLength={180}
              />
            </div>
          )}

          <p className="cancel-order-label">
            Vui lòng chọn lý do hủy đơn hàng:
          </p>

          <div className="cancel-order-reasons">
            {PRESET_REASONS.map((reason) => (
              <label
                key={reason}
                className={`cancel-reason-item ${
                  selectedReason === reason ? "active" : ""
                }`}
              >
                <input
                  type="radio"
                  name="cancel-reason"
                  value={reason}
                  checked={selectedReason === reason}
                  onChange={() => setSelectedReason(reason)}
                  disabled={submitting}
                />
                <span>{reason}</span>
              </label>
            ))}
          </div>

          {selectedReason === "Lý do khác" && (
            <textarea
              className="cancel-reason-textarea"
              rows={3}
              placeholder="Nhập lý do hủy đơn của bạn..."
              value={customReason}
              onChange={(event) => setCustomReason(event.target.value)}
              disabled={submitting}
              maxLength={250}
            />
          )}

          {error && <p className="cancel-order-error">{error}</p>}

          <div className="cancel-order-actions">
            <button
              type="button"
              className="cancel-btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Giữ lại đơn
            </button>
            <button
              type="submit"
              className="cancel-btn-danger"
              disabled={submitting}
            >
              {submitting ? "Đang hủy..." : "Xác nhận hủy đơn"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

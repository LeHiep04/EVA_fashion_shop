/**
 * [File]: CheckoutOrderSummary.tsx
 * [Khu vực]: Component Thanh toán
 * [Mô tả]: Khối tóm tắt đơn hàng, nhập mã Voucher, hiển thị phí ship GHN và nút Đặt hàng
 * [Hàm / Thành phần chính]: CheckoutOrderSummary, price
 */
import { Tag, X } from "lucide-react";
import { formatPrice } from "../../services/productService";
import type { ApplyVoucherResult } from "../../services/voucherService";
import type { CartItem } from "../../contexts/cart-context";

interface CheckoutOrderSummaryProps {
  items: CartItem[];
  totalItems: number;
  totalPrice: number;
  calculatingShipping: boolean;
  shippingFee: number | null;
  shippingLeadtime: string | null;
  voucherCodeInput: string;
  onChangeVoucherCode: (value: string) => void;
  appliedVoucher: ApplyVoucherResult | null;
  voucherLoading: boolean;
  voucherMessage: { type: "success" | "error"; text: string } | null;
  onApplyVoucher: (event: React.FormEvent<HTMLFormElement>) => void;
  onRemoveVoucher: () => void;
  submitting: boolean;
  canSubmit: boolean;
  onSubmitOrder: () => void;
}

export default function CheckoutOrderSummary({
  items,
  totalItems,
  totalPrice,
  calculatingShipping,
  shippingFee,
  shippingLeadtime,
  voucherCodeInput,
  onChangeVoucherCode,
  appliedVoucher,
  voucherLoading,
  voucherMessage,
  onApplyVoucher,
  onRemoveVoucher,
  submitting,
  canSubmit,
  onSubmitOrder,
}: CheckoutOrderSummaryProps) {
  return (
    <aside className="checkout-summary">
      <h2>Đơn hàng của bạn</h2>

      <div className="checkout-product-list">
        {items.map((item) => {
          const price = Number(
            item.variant.gia_rieng ??
              item.product.gia_khuyen_mai ??
              item.product.gia
          );

          return (
            <div className="checkout-product" key={item.variant.ma_bien_the}>
              <div className="checkout-product-info">
                <strong>{item.product.ten_sp}</strong>
                <span>{item.quantity} sản phẩm</span>
              </div>
              <strong>{formatPrice(price * item.quantity)}</strong>
            </div>
          );
        })}
      </div>

      <div className="checkout-summary-row">
        <span>Tạm tính ({totalItems} sản phẩm)</span>
        <strong>{formatPrice(totalPrice)}</strong>
      </div>

      <div className="checkout-summary-row">
        <span>Phí vận chuyển (GHN)</span>
        <strong>
          {calculatingShipping
            ? "Đang tính..."
            : shippingFee !== null
              ? formatPrice(shippingFee)
              : "Chưa chọn địa chỉ"}
        </strong>
      </div>

      {shippingLeadtime && (
        <div
          className="checkout-summary-row"
          style={{ fontSize: "0.85rem", color: "#047857" }}
        >
          <span>Dự kiến giao hàng</span>
          <strong>
            {new Date(shippingLeadtime).toLocaleDateString("vi-VN", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            })}
          </strong>
        </div>
      )}

      <div
        className="checkout-voucher-section"
        style={{
          margin: "16px 0",
          padding: "14px",
          background: "#f9fafb",
          borderRadius: "8px",
          border: "1px dashed #d1d5db",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            marginBottom: "8px",
            fontWeight: 600,
            fontSize: "0.9rem",
            color: "#374151",
          }}
        >
          <Tag size={16} color="#d97706" />
          <span>Mã giảm giá & Khuyến mãi</span>
        </div>

        {!appliedVoucher ? (
          <form onSubmit={onApplyVoucher} style={{ display: "flex", gap: "8px" }}>
            <input
              type="text"
              placeholder="Nhập mã (VD: BLACKFRIDAY)"
              value={voucherCodeInput}
              onChange={(e) => onChangeVoucherCode(e.target.value.toUpperCase())}
              style={{
                flex: 1,
                padding: "8px 12px",
                fontSize: "0.85rem",
                textTransform: "uppercase",
                letterSpacing: "1px",
                border: "1px solid #d1d5db",
                borderRadius: "6px",
                fontWeight: 600,
                outline: "none",
              }}
            />
            <button
              type="submit"
              disabled={voucherLoading || !voucherCodeInput.trim()}
              style={{
                padding: "8px 16px",
                background: "#111827",
                color: "#fff",
                border: "none",
                borderRadius: "6px",
                fontSize: "0.85rem",
                fontWeight: 600,
                cursor:
                  voucherLoading || !voucherCodeInput.trim()
                    ? "not-allowed"
                    : "pointer",
                opacity: voucherLoading || !voucherCodeInput.trim() ? 0.6 : 1,
                whiteSpace: "nowrap",
              }}
            >
              {voucherLoading ? "Đang áp..." : "Áp dụng"}
            </button>
          </form>
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "#ecfdf5",
              border: "1px solid #6ee7b7",
              borderRadius: "6px",
              padding: "8px 12px",
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <strong style={{ color: "#065f46", fontSize: "0.9rem" }}>
                  {appliedVoucher.ma_code}
                </strong>
                <span
                  style={{
                    background: "#d1fae5",
                    color: "#047857",
                    padding: "2px 6px",
                    borderRadius: "4px",
                    fontSize: "0.75rem",
                    fontWeight: 600,
                  }}
                >
                  {appliedVoucher.loai_giam === "PERCENT"
                    ? `-${appliedVoucher.gia_tri_giam}%`
                    : `-${formatPrice(appliedVoucher.gia_tri_giam)}`}
                </span>
              </div>
              <small style={{ color: "#047857", display: "block" }}>
                {appliedVoucher.ten_voucher}
              </small>
            </div>
            <button
              type="button"
              onClick={onRemoveVoucher}
              title="Gỡ mã giảm giá"
              style={{
                background: "transparent",
                border: "none",
                color: "#dc2626",
                cursor: "pointer",
                padding: "4px",
                display: "flex",
                alignItems: "center",
              }}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {voucherMessage && (
          <p
            style={{
              margin: "8px 0 0 0",
              fontSize: "0.8rem",
              color: voucherMessage.type === "success" ? "#059669" : "#dc2626",
              fontWeight: 500,
            }}
          >
            {voucherMessage.text}
          </p>
        )}
      </div>

      {appliedVoucher && (
        <div className="checkout-summary-row" style={{ color: "#059669" }}>
          <span>Giảm giá Voucher</span>
          <strong>-{formatPrice(appliedVoucher.tien_giam)}</strong>
        </div>
      )}

      <div className="checkout-summary-total">
        <span>Tổng thanh toán</span>
        <strong>
          {formatPrice(
            Math.max(
              0,
              totalPrice + (shippingFee || 0) - (appliedVoucher?.tien_giam || 0)
            )
          )}
        </strong>
      </div>

      <button
        type="button"
        className="checkout-submit"
        onClick={onSubmitOrder}
        disabled={submitting || !canSubmit}
      >
        {submitting ? "ĐANG XỬ LÝ..." : "XÁC NHẬN ĐẶT HÀNG"}
      </button>

      <p className="checkout-secure-note">
        Thông tin đơn hàng của bạn được xử lý an toàn.
      </p>
    </aside>
  );
}

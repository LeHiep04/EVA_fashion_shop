/**
 * [File]: CheckoutPaymentSection.tsx
 * [Khu vực]: Component Thanh toán
 * [Mô tả]: Khối chọn phương thức thanh toán (COD hoặc SePay VietQR) và nhập ghi chú đơn
 * [Hàm / Thành phần chính]: CheckoutPaymentSection
 */
import { CreditCard, ShoppingBag, Truck } from "lucide-react";
import { formatPrice } from "../../services/productService";
import type { PaymentMethod } from "../../services/checkoutService";

interface CheckoutPaymentSectionProps {
  calculatingShipping: boolean;
  shippingFee: number | null;
  shippingLeadtime: string | null;
  paymentMethod: PaymentMethod;
  onChangePaymentMethod: (method: PaymentMethod) => void;
  note: string;
  onChangeNote: (value: string) => void;
}

export default function CheckoutPaymentSection({
  calculatingShipping,
  shippingFee,
  shippingLeadtime,
  paymentMethod,
  onChangePaymentMethod,
  note,
  onChangeNote,
}: CheckoutPaymentSectionProps) {
  return (
    <>
      <section className="checkout-section">
        <div className="checkout-section-heading">
          <Truck size={20} />
          <h2>Phương thức vận chuyển</h2>
        </div>

        <div className="checkout-shipping-ghn-card">
          <div className="ghn-card-badge">
            <span>GIAO HÀNG NHANH</span>
            <small>Môi trường thử nghiệm (Dev)</small>
          </div>
          <div className="ghn-card-body">
            <strong>Dịch vụ Chuẩn - GHN Express</strong>
            <p>
              {calculatingShipping ? (
                <span style={{ color: "#d97706" }}>
                  Đang kết nối GHN tính phí tự động...
                </span>
              ) : shippingLeadtime ? (
                <>
                  Dự kiến nhận hàng:{" "}
                  <strong style={{ color: "#047857" }}>
                    {new Date(shippingLeadtime).toLocaleDateString("vi-VN", {
                      weekday: "long",
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                    })}
                  </strong>
                </>
              ) : (
                "Chọn địa chỉ nhận hàng để GHN tính cước và thời gian giao hàng."
              )}
            </p>
          </div>
          <div className="ghn-card-price">
            {calculatingShipping ? (
              <span>Đang tính...</span>
            ) : shippingFee !== null ? (
              <strong>{formatPrice(shippingFee)}</strong>
            ) : (
              <span>Chưa tính</span>
            )}
          </div>
        </div>
      </section>

      <section className="checkout-section">
        <div className="checkout-section-heading">
          <CreditCard size={20} />
          <h2>Phương thức thanh toán</h2>
        </div>

        <div className="checkout-payment-list">
          <label
            className={`checkout-payment-card ${
              paymentMethod === "COD" ? "selected" : ""
            }`}
          >
            <input
              type="radio"
              name="paymentMethod"
              value="COD"
              checked={paymentMethod === "COD"}
              onChange={() => onChangePaymentMethod("COD")}
              className="checkout-payment-input"
            />
            <span className="checkout-payment-radio" />
            <div className="checkout-payment-body">
              <strong>Thanh toán khi nhận hàng (COD)</strong>
              <p>Thanh toán bằng tiền mặt khi nhận được sản phẩm.</p>
            </div>
          </label>

          <label
            className={`checkout-payment-card ${
              paymentMethod === "BANKING" ? "selected" : ""
            }`}
          >
            <input
              type="radio"
              name="paymentMethod"
              value="BANKING"
              checked={paymentMethod === "BANKING"}
              onChange={() => onChangePaymentMethod("BANKING")}
              className="checkout-payment-input"
            />
            <span className="checkout-payment-radio" />
            <div className="checkout-payment-body">
              <div className="checkout-payment-title-row">
                <strong>Chuyển khoản ngân hàng (VietQR · SePay)</strong>
                <span className="sepay-badge">Xác nhận tự động</span>
              </div>
              <p>
                Quét mã VietQR qua ứng dụng ngân hàng bất kỳ. Hệ thống tự động xác nhận đơn hàng ngay sau khi nhận tiền.
              </p>
            </div>
          </label>
        </div>
      </section>

      <section className="checkout-section">
        <div className="checkout-section-heading">
          <ShoppingBag size={20} />
          <h2>Ghi chú đơn hàng</h2>
        </div>

        <textarea
          className="checkout-note"
          value={note}
          onChange={(event) => onChangeNote(event.target.value)}
          placeholder="Ghi chú cho người bán (không bắt buộc)"
          maxLength={500}
          rows={4}
        />
      </section>
    </>
  );
}

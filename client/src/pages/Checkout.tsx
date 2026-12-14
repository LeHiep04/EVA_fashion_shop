/**
 * [File]: Checkout.tsx
 * [Khu vực]: Trang Thanh toán
 * [Mô tả]: Trang đặt hàng: chọn địa chỉ, tính phí ship GHN, áp Voucher, chọn COD/SePay và gửi đơn
 * [Hàm / Thành phần chính]: Checkout, navigate, fetchAddresses, data, defaultAddress, fetchFee, result, handleMapSelect
 */

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { useCart } from "../contexts/useCart";
import { formatPrice } from "../services/productService";
import {
  createCheckoutOrder,
  getMyAddresses,
  addAddress,
  type ShippingAddress,
  type AddressFormData,
  type PaymentMethod,
} from "../services/checkoutService";
import { applyVoucher, type ApplyVoucherResult } from "../services/voucherService";
import { type AddressMapResult } from "../components/common/AddressMapPicker";
import { calculateShippingFee } from "../services/shippingService";
import CheckoutAddressSection from "../components/checkout/CheckoutAddressSection";
import CheckoutPaymentSection from "../components/checkout/CheckoutPaymentSection";
import CheckoutOrderSummary from "../components/checkout/CheckoutOrderSummary";

import "../styles/checkout.css";

function Checkout() {
  const navigate = useNavigate();
  const { items, totalItems, totalPrice, clearCart } = useCart();

  const [addresses, setAddresses] = useState<ShippingAddress[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("COD");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [shippingFee, setShippingFee] = useState<number | null>(null);
  const [shippingLeadtime, setShippingLeadtime] = useState<string | null>(null);
  const [calculatingShipping, setCalculatingShipping] = useState(false);

  // Voucher state
  const [voucherCodeInput, setVoucherCodeInput] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState<ApplyVoucherResult | null>(null);
  const [voucherLoading, setVoucherLoading] = useState(false);
  const [voucherMessage, setVoucherMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [newAddress, setNewAddress] = useState<AddressFormData>({
    nguoi_nhan: "",
    so_dien_thoai: "",
    dia_chi_chi_tiet: "",
    phuong_xa: "",
    quan_huyen: "",
    tinh_thanh: "",
    mac_dinh: false,
  });
  useEffect(() => {
  if (items.length === 0) return;

  const fetchAddresses = async () => {
    try {
      const data = await getMyAddresses();

      setAddresses(data);

      const defaultAddress = data.find(
        (address) => Number(address.mac_dinh) === 1
      );

      setSelectedAddress(
        defaultAddress?.ma_dia_chi ?? data[0]?.ma_dia_chi ?? null
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải địa chỉ giao hàng."
      );
    } finally {
      setLoading(false);
    }
  };

  fetchAddresses();
}, [items.length]);

  // Tự động tính phí vận chuyển & thời gian giao hàng GHN khi chọn địa chỉ
  useEffect(() => {
    let cancelled = false;

    const fetchFee = async () => {
      if (!selectedAddress) {
        setShippingFee(null);
        setShippingLeadtime(null);
        return;
      }

      try {
        setCalculatingShipping(true);
        const result = await calculateShippingFee({
          ma_dia_chi: selectedAddress,
          insuranceValue: totalPrice,
        });

        if (!cancelled) {
          setShippingFee(result.phi_van_chuyen);
          setShippingLeadtime(result.thoi_gian_du_kien);
        }
      } catch (err) {
        if (!cancelled) {
          console.warn("Lỗi tính phí GHN:", err);
          setShippingFee(25000);
        }
      } finally {
        if (!cancelled) {
          setCalculatingShipping(false);
        }
      }
    };

    void fetchFee();

    return () => {
      cancelled = true;
    };
  }, [selectedAddress, totalPrice]);
 
  const handleMapSelect = (geo: AddressMapResult) => {
    setNewAddress((prev) => ({
      ...prev,
      dia_chi_chi_tiet: geo.dia_chi_chi_tiet || prev.dia_chi_chi_tiet,
      phuong_xa: geo.phuong_xa || prev.phuong_xa,
      quan_huyen: geo.quan_huyen || prev.quan_huyen,
      tinh_thanh: geo.tinh_thanh || prev.tinh_thanh,
    }));
  };

  const handleAddAddress = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      setSavingAddress(true);
      setError("");

      await addAddress(newAddress);

      const data = await getMyAddresses();
      setAddresses(data);

      
      const addedAddress = data.find(
        (address) =>
          address.nguoi_nhan === newAddress.nguoi_nhan &&
          address.so_dien_thoai === newAddress.so_dien_thoai &&
          address.dia_chi_chi_tiet === newAddress.dia_chi_chi_tiet
      );

      if (addedAddress) {
        setSelectedAddress(addedAddress.ma_dia_chi);
      }

      setNewAddress({
        nguoi_nhan: "",
        so_dien_thoai: "",
        dia_chi_chi_tiet: "",
        phuong_xa: "",
        quan_huyen: "",
        tinh_thanh: "",
        mac_dinh: false,
      });

      setShowAddressForm(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể thêm địa chỉ mới."
      );
    } finally {
      setSavingAddress(false);
    }
  };
  const handleApplyVoucher = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const code = voucherCodeInput.trim().toUpperCase();
    if (!code) {
      setVoucherMessage({ type: "error", text: "Vui lòng nhập mã giảm giá." });
      return;
    }

    try {
      setVoucherLoading(true);
      setVoucherMessage(null);
      const checkoutItems = items.map((it) => ({
        ma_bien_the: it.variant.ma_bien_the,
        so_luong: it.quantity,
      }));
      const res = await applyVoucher(code, totalPrice, checkoutItems);
      if (res && res.tien_giam !== undefined) {
        setAppliedVoucher(res);
        const scopeText =
          res.pham_vi_ap_dung === "CATEGORY" && res.ten_dm
            ? ` (dành riêng cho ${res.ten_dm})`
            : "";
        setVoucherMessage({
          type: "success",
          text: `Áp dụng thành công${scopeText}: Giảm ${formatPrice(res.tien_giam)} (${res.loai_giam === "PERCENT" ? `${res.gia_tri_giam}%` : "Cố định"})`,
        });
      } else {
        setAppliedVoucher(null);
        setVoucherMessage({ type: "error", text: "Mã giảm giá không hợp lệ." });
      }
    } catch (err) {
      setAppliedVoucher(null);
      setVoucherMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể áp dụng mã giảm giá.",
      });
    } finally {
      setVoucherLoading(false);
    }
  };

  const handleRemoveVoucher = () => {
    setAppliedVoucher(null);
    setVoucherCodeInput("");
    setVoucherMessage(null);
  };

  const handleSubmit = async () => {
    if (!selectedAddress) {
      setError("Vui lòng chọn địa chỉ giao hàng.");
      return;
    }

    if (items.length === 0) {
      setError("Giỏ hàng của bạn đang trống.");
      return;
    }

    try {
      setSubmitting(true);
      setError("");

      const order = await createCheckoutOrder({
        ma_dia_chi: selectedAddress,
        ghi_chu: note.trim(),
        ma_voucher: appliedVoucher?.ma_voucher,
        phuong_thuc: paymentMethod,
        items: items.map((item) => ({
          ma_bien_the: item.variant.ma_bien_the,
          so_luong: item.quantity,
        })),
      });

      clearCart();

      if (paymentMethod === "BANKING") {
        navigate(`/checkout/sepay/${order.ma_dh}`, {
          replace: true,
          state: { order },
        });
      } else {
        navigate("/checkout/success", {
          replace: true,
          state: { order },
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Đặt hàng thất bại. Vui lòng thử lại."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (items.length === 0 && !loading) {
    return (
      <main className="checkout-page">
        <div className="checkout-empty">
          <ShoppingBag size={42} />
          <h2>Giỏ hàng đang trống</h2>
          <p>Hãy chọn sản phẩm trước khi tiến hành thanh toán.</p>
          <Link to="/products" className="checkout-primary-link">
            Tiếp tục mua sắm
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="checkout-page">
      <div className="checkout-container">
        <div className="checkout-breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <Link to="/cart">Giỏ hàng</Link>
          <span>/</span>
          <span>Thanh toán</span>
        </div>

        <header className="checkout-heading">
          <span>THANH TOÁN AN TOÀN</span>
          <h1>Thanh toán<span>.</span></h1>
          <p>Hoàn tất thông tin để đặt hàng tại EVA.</p>
        </header>

        {error && <div className="checkout-error">{error}</div>}

        {loading ? (
          <div className="checkout-loading">Đang tải thông tin thanh toán...</div>
        ) : (
          <div className="checkout-layout">
            <div className="checkout-main">
              <CheckoutAddressSection
                addresses={addresses}
                selectedAddress={selectedAddress}
                onSelectAddress={setSelectedAddress}
                showAddressForm={showAddressForm}
                onToggleAddressForm={() => setShowAddressForm(!showAddressForm)}
                newAddress={newAddress}
                onChangeNewAddress={setNewAddress}
                onMapSelect={handleMapSelect}
                onSubmitNewAddress={handleAddAddress}
                savingAddress={savingAddress}
              />

              <CheckoutPaymentSection
                calculatingShipping={calculatingShipping}
                shippingFee={shippingFee}
                shippingLeadtime={shippingLeadtime}
                paymentMethod={paymentMethod}
                onChangePaymentMethod={setPaymentMethod}
                note={note}
                onChangeNote={setNote}
              />

              <Link to="/cart" className="checkout-back-link">
                <ArrowLeft size={16} />
                Quay lại giỏ hàng
              </Link>
            </div>

            <CheckoutOrderSummary
              items={items}
              totalItems={totalItems}
              totalPrice={totalPrice}
              calculatingShipping={calculatingShipping}
              shippingFee={shippingFee}
              shippingLeadtime={shippingLeadtime}
              voucherCodeInput={voucherCodeInput}
              onChangeVoucherCode={setVoucherCodeInput}
              appliedVoucher={appliedVoucher}
              voucherLoading={voucherLoading}
              voucherMessage={voucherMessage}
              onApplyVoucher={handleApplyVoucher}
              onRemoveVoucher={handleRemoveVoucher}
              submitting={submitting}
              canSubmit={addresses.length > 0 && Boolean(selectedAddress)}
              onSubmitOrder={handleSubmit}
            />
          </div>
        )}
      </div>
    </main>
  );
}

export default Checkout;

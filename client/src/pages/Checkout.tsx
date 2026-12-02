
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, MapPin, ShoppingBag, Truck, Plus, Save } from "lucide-react";
import { useCart } from "../contexts/useCart";
import { formatPrice, getProductPrice } from "../services/productService";
import { notifyFlashSaleChanged, useFlashSale } from "../hooks/useFlashSale";
import { useProductQuery } from "../hooks/useProductQuery";
import {
  createCheckoutOrder,
  getMyAddresses,
  addAddress,
  getUpdatedCheckoutPricing,
  type ShippingAddress,
  type AddressFormData,
} from "../services/checkoutService";
import {
  applyVoucher,
  flashSaleShortageMessage,
  getCartPricingError,
  getVoucherError,
  quoteCart,
  toCheckoutItems,
  type CartPricing,
} from "../services/voucherService";

import "../styles/checkout.css";

const changedPriceMessage = "Giá đơn hàng đã thay đổi. Vui lòng kiểm tra và xác nhận lại.";
const changedFlashSaleMessage = "Flash Sale đã thay đổi, hết hạn hoặc không còn đủ lượt. Vui lòng kiểm tra và xác nhận lại báo giá.";

function quoteChangeMessage(current: CartPricing, latest: CartPricing) {
  const updatedByVariant = new Map(latest.chi_tiet.map((item) => [item.ma_bien_the, item]));
  const flashSaleLost = current.chi_tiet.some((item) => item.ma_flash_sale != null
    && updatedByVariant.get(item.ma_bien_the)?.ma_flash_sale !== item.ma_flash_sale);
  return flashSaleLost ? changedFlashSaleMessage : changedPriceMessage;
}

function samePricing(current: CartPricing, latest: CartPricing) {
  const byVariant = new Map(current.chi_tiet.map((item) => [item.ma_bien_the, item]));
  return current.ma_voucher === latest.ma_voucher
    && current.tam_tinh === latest.tam_tinh
    && current.tien_giam === latest.tien_giam
    && current.phi_van_chuyen === latest.phi_van_chuyen
    && current.tong_tien === latest.tong_tien
    && current.chi_tiet.length === latest.chi_tiet.length
    && latest.chi_tiet.every((item) => {
      const previous = byVariant.get(item.ma_bien_the);
      return previous?.don_gia === item.don_gia && previous.so_luong === item.so_luong
        && previous.ma_flash_sale === item.ma_flash_sale;
    });
}

function Checkout() {
  const { items } = useCart();
  if (items.length) return <CheckoutContent />;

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

function CheckoutContent() {
  const navigate = useNavigate();
  const { items, totalItems, clearCart } = useCart();
  const { quoteVersion } = useFlashSale();
  const checkoutItems = useMemo(() => toCheckoutItems(items), [items]);
  const [voucherInput, setVoucherInput] = useState("");
  const [voucherCode, setVoucherCode] = useState("");
  const lastPreview = useRef<{ items: typeof checkoutItems; code: string; pricing: CartPricing }>(null);
  const loadPricing = useCallback(async (signal: AbortSignal) => {
    let voucherError: string | null = null;
    const pricing = voucherCode
      ? await applyVoucher(voucherCode, checkoutItems, signal).catch((err: unknown) => {
        if (signal.aborted) throw err;
        voucherError = getVoucherError(err, "Không thể áp dụng mã giảm giá.");
        return quoteCart(checkoutItems, signal);
      })
      : await quoteCart(checkoutItems, signal);
    const previous = lastPreview.current;
    const priceChangeMessage = previous?.items === checkoutItems && previous.code === voucherCode
      && previous.pricing.ma_voucher === pricing.ma_voucher && !samePricing(previous.pricing, pricing)
      ? quoteChangeMessage(previous.pricing, pricing) : undefined;
    if (!signal.aborted) lastPreview.current = { items: checkoutItems, code: voucherCode, pricing };
    return { pricing, voucherError, priceChangeMessage };
  }, [checkoutItems, voucherCode]);
  const { data: preview, loading: checkingPrice, error: pricingError, retry: retryPricing } =
    useProductQuery(loadPricing, getCartPricingError, quoteVersion);
  const [review, setReview] = useState<{ source: typeof preview; pricing: CartPricing; message: string }>();
  const pendingReview = review?.source === preview ? review : undefined;
  const pricing = pendingReview?.pricing ?? preview?.pricing;
  const pricedItems = new Map(pricing?.chi_tiet.map((item) => [item.ma_bien_the, item]));
  const cartPriceChanged = pricing && items.some((item) =>
    pricedItems.get(item.variant.ma_bien_the)?.don_gia !== getProductPrice(item.product, item.variant));
  const priceNotice = pendingReview?.message ?? preview?.priceChangeMessage
    ?? (cartPriceChanged ? changedPriceMessage : undefined);

  const [addresses, setAddresses] = useState<ShippingAddress[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);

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
}, []);
 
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
  const handleSubmit = async () => {
    if (!selectedAddress) {
      setError("Vui lòng chọn địa chỉ giao hàng.");
      return;
    }

    if (!pricing || submitting) return;

    try {
      setSubmitting(true);
      setError("");

      const latest = pricing.voucher
        ? await applyVoucher(pricing.voucher.ma_code, checkoutItems)
        : await quoteCart(checkoutItems);
      if (!samePricing(pricing, latest)) {
        setReview({ source: preview, pricing: latest, message: quoteChangeMessage(pricing, latest) });
        return;
      }

      const order = await createCheckoutOrder({
        ma_dia_chi: selectedAddress,
        ghi_chu: note.trim(),
        items: checkoutItems,
        ma_voucher: latest.ma_voucher,
        expected_pricing: {
          tam_tinh: latest.tam_tinh,
          tien_giam: latest.tien_giam,
          phi_van_chuyen: latest.phi_van_chuyen,
          tong_tien: latest.tong_tien,
          chi_tiet: latest.chi_tiet.map(({ ma_bien_the, so_luong, don_gia, ma_flash_sale }) => ({
            ma_bien_the, so_luong, don_gia, ma_flash_sale,
          })),
        },
      });

      
      clearCart();
      notifyFlashSaleChanged();

      navigate("/checkout/success", {
        replace: true,
        state: { order },
      });
    } catch (err) {
      const updated = getUpdatedCheckoutPricing(err);
      if (updated) {
        setReview({ source: preview, pricing: updated.pricing, message: updated.message ?? changedPriceMessage });
      } else {
        setError(getVoucherError(err, "Đặt hàng thất bại. Vui lòng thử lại."));
        retryPricing();
      }
    } finally {
      setSubmitting(false);
    }
  };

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

        {error && <div className="checkout-error" role="alert">{error}</div>}

        {loading ? (
          <div className="checkout-loading">Đang tải thông tin thanh toán...</div>
        ) : (
          <div className="checkout-layout">
            <div className="checkout-main">
              <section className="checkout-section">
                <div className="checkout-section-heading">
                  <MapPin size={20} />
                  <h2>Địa chỉ giao hàng</h2>
                </div>

                <div className="checkout-address-actions">
                  <button
                    type="button"
                    className="checkout-add-address-btn"
                    onClick={() => setShowAddressForm(!showAddressForm)}
                  >
                    <Plus size={16} />
                    {showAddressForm ? "Đóng biểu mẫu" : "Thêm địa chỉ mới"}
                  </button>

                  <Link to="/addresses" className="checkout-manage-address-link">
                    Quản lý sổ địa chỉ
                  </Link>
                </div>

                {showAddressForm && (
                  <form className="checkout-new-address-form" onSubmit={handleAddAddress}>
                    <h3>Thông tin địa chỉ mới</h3>

                    <div className="checkout-address-form-grid">
                      <input
                        type="text"
                        placeholder="Tên người nhận"
                        value={newAddress.nguoi_nhan}
                        onChange={(event) =>
                          setNewAddress({ ...newAddress, nguoi_nhan: event.target.value })
                        }
                        required
                      />

                      <input
                        type="tel"
                        placeholder="Số điện thoại"
                        value={newAddress.so_dien_thoai}
                        onChange={(event) =>
                          setNewAddress({
                            ...newAddress,
                            so_dien_thoai: event.target.value,
                          })
                        }
                        required
                      />

                      <input
                        type="text"
                        placeholder="Địa chỉ chi tiết (số nhà, tên đường...)"
                        value={newAddress.dia_chi_chi_tiet}
                        onChange={(event) =>
                          setNewAddress({
                            ...newAddress,
                            dia_chi_chi_tiet: event.target.value,
                          })
                        }
                        required
                      />

                      <input
                        type="text"
                        placeholder="Phường / Xã"
                        value={newAddress.phuong_xa}
                        onChange={(event) =>
                          setNewAddress({ ...newAddress, phuong_xa: event.target.value })
                        }
                        required
                      />

                      <input
                        type="text"
                        placeholder="Quận / Huyện"
                        value={newAddress.quan_huyen}
                        onChange={(event) =>
                          setNewAddress({ ...newAddress, quan_huyen: event.target.value })
                        }
                        required
                      />

                      <input
                        type="text"
                        placeholder="Tỉnh / Thành phố"
                        value={newAddress.tinh_thanh}
                        onChange={(event) =>
                          setNewAddress({ ...newAddress, tinh_thanh: event.target.value })
                        }
                        required
                      />
                    </div>

                    <label className="checkout-default-address">
                      <input
                        type="checkbox"
                        checked={newAddress.mac_dinh}
                        onChange={(event) =>
                          setNewAddress({ ...newAddress, mac_dinh: event.target.checked })
                        }
                      />
                      Đặt làm địa chỉ mặc định
                    </label>

                    <button
                      type="submit"
                      className="checkout-save-address-btn"
                      disabled={savingAddress}
                    >
                      <Save size={16} />
                      {savingAddress ? "ĐANG LƯU..." : "LƯU ĐỊA CHỈ"}
                    </button>
                  </form>
                )}

                {addresses.length === 0 ? (
                  <div className="checkout-no-address">
                    <p>Bạn chưa có địa chỉ giao hàng.</p>
                    <span>Hãy thêm địa chỉ mới để tiếp tục đặt hàng.</span>
                  </div>
                ) : (
                  <div className="checkout-address-list">
                    {addresses.map((address) => (
                      <label
                        key={address.ma_dia_chi}
                        className={`checkout-address-card ${
                          selectedAddress === address.ma_dia_chi ? "selected" : ""
                        }`}
                      >
                        <input
                          type="radio"
                          name="shipping-address"
                          checked={selectedAddress === address.ma_dia_chi}
                          onChange={() => setSelectedAddress(address.ma_dia_chi)}
                        />

                        <div className="checkout-address-info">
                          <div className="checkout-address-name">
                            <strong>{address.nguoi_nhan}</strong>
                            <span>{address.so_dien_thoai}</span>
                            {Number(address.mac_dinh) === 1 && <small>Mặc định</small>}
                          </div>

                          <p>
                            {address.dia_chi_chi_tiet}, {address.phuong_xa},{" "}
                            {address.quan_huyen}, {address.tinh_thanh}
                          </p>
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </section>

              <section className="checkout-section">
                <div className="checkout-section-heading">
                  <Truck size={20} />
                  <h2>Phương thức thanh toán</h2>
                </div>

                <div className="checkout-payment-card selected">
                  <span className="checkout-payment-radio" />
                  <div>
                    <strong>Thanh toán khi nhận hàng (COD)</strong>
                    <p>Thanh toán bằng tiền mặt khi nhận được sản phẩm.</p>
                  </div>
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
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Ghi chú cho người bán (không bắt buộc)"
                  maxLength={500}
                  rows={4}
                />
              </section>

              <Link to="/cart" className="checkout-back-link">
                <ArrowLeft size={16} />
                Quay lại giỏ hàng
              </Link>
            </div>

            <aside className="checkout-summary">
              <h2>Đơn hàng của bạn</h2>

              <div className="checkout-product-list">
                {items.map((item) => {
                  const priced = pricedItems.get(item.variant.ma_bien_the);

                  return (
                    <div
                      className="checkout-product"
                      key={item.variant.ma_bien_the}
                    >
                      <div className="checkout-product-info">
                        <strong>{item.product.ten_sp}</strong>
                        <span>
                          {item.quantity} sản phẩm{priced?.sale_campaign && " · Flash Sale"}
                        </span>
                      </div>
                      <strong>{priced ? formatPrice(priced.thanh_tien) : "—"}</strong>
                    </div>
                  );
                })}
              </div>

              <form className="checkout-voucher" onSubmit={(event) => {
                event.preventDefault();
                const code = voucherInput.trim().toUpperCase();
                if (!code) return;
                setError("");
                setReview(undefined);
                if (code === voucherCode) retryPricing();
                else setVoucherCode(code);
              }}>
                {pricing?.voucher ? (
                  <div className="checkout-voucher-applied">
                    <strong>{pricing.voucher.ma_code} · Đã áp dụng</strong>
                    <button type="button" disabled={submitting} onClick={() => {
                      setVoucherCode("");
                      setVoucherInput("");
                      setError("");
                      setReview(undefined);
                    }}>Bỏ mã</button>
                  </div>
                ) : (
                  <>
                    <label htmlFor="checkout-voucher-code">Mã giảm giá</label>
                    <div className="checkout-voucher-entry">
                      <input id="checkout-voucher-code" value={voucherInput} maxLength={50}
                        onChange={(event) => setVoucherInput(event.target.value)} />
                      <button type="submit" disabled={submitting || checkingPrice || !voucherInput.trim()}>Áp dụng</button>
                    </div>
                  </>
                )}
                {preview?.voucherError && <p role="alert">{preview.voucherError}</p>}
              </form>

              {checkingPrice && <p className="checkout-price-notice" role="status">Đang kiểm tra giá và tồn kho…</p>}
              {pricingError && (
                <div className="checkout-price-notice" role="alert">
                  <p>{pricingError}</p>
                  <button type="button" onClick={retryPricing}>Kiểm tra lại</button>
                </div>
              )}
              {priceNotice && <p className="checkout-price-notice" role="status">{priceNotice}</p>}
              {pricing?.flash_sale_shortages.map((shortage) => (
                <p key={shortage.ma_flash_sale} className="checkout-price-notice" role="status">
                  {flashSaleShortageMessage(shortage)}
                </p>
              ))}

              <div className="checkout-summary-row">
                <span>Tạm tính ({totalItems} sản phẩm)</span>
                <strong>{pricing ? formatPrice(pricing.tam_tinh) : "—"}</strong>
              </div>

              <div className="checkout-summary-row">
                <span>Tiền giảm từ voucher</span>
                <strong>{pricing?.tien_giam ? `-${formatPrice(pricing.tien_giam)}` : formatPrice(0)}</strong>
              </div>

              <div className="checkout-summary-row">
                <span>Phí vận chuyển</span>
                <strong>{pricing?.phi_van_chuyen ? formatPrice(pricing.phi_van_chuyen) : "Miễn phí"}</strong>
              </div>

              <div className="checkout-summary-total">
                <span>Tổng thanh toán</span>
                <strong>{pricing ? formatPrice(pricing.tong_tien) : "—"}</strong>
              </div>

              <button
                type="button"
                className="checkout-submit"
                onClick={handleSubmit}
                disabled={
                  submitting ||
                  checkingPrice ||
                  !pricing ||
                  addresses.length === 0 ||
                  !selectedAddress
                }
              >
                {submitting ? "ĐANG XỬ LÝ..." : "XÁC NHẬN ĐẶT HÀNG"}
              </button>

              <p className="checkout-secure-note">
                Thông tin đơn hàng của bạn được xử lý an toàn.
              </p>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}

export default Checkout;

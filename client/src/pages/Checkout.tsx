
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { isAxiosError } from "axios";
import { ArrowLeft, MapPin, ShoppingBag, Truck, Plus } from "lucide-react";
import ShippingAddressForm from "../components/common/ShippingAddressForm";
import CheckoutShippingPanel from "../components/checkout/CheckoutShippingPanel";
import FreeShippingNotice from "../components/common/FreeShippingNotice";
import VoucherEntry from "../components/common/VoucherEntry";
import { useCheckoutShippingQuote } from "../hooks/useCheckoutShippingQuote";
import { useBankingCheckout } from "../hooks/useBankingCheckout";
import { hasCheckoutIntent, useCheckoutIntent } from "../hooks/useCheckoutIntent";
import { createBankingOrder } from "../services/paymentService";
import { useCart } from "../contexts/useCart";
import { useAuth } from "../contexts/useAuth";
import { formatPrice, getProductPrice } from "../services/productService";
import { notifyFlashSaleChanged, useFlashSale } from "../hooks/useFlashSale";
import { useProductQuery } from "../hooks/useProductQuery";
import {
  createCheckoutOrder,
  getMyAddresses,
  addAddress,
  updateAddress,
  addressUpdateRequired,
  formatShippingAddress,
  getAddressError,
  getUpdatedCheckoutPricing,
  getCheckoutSubmissionError,
  type ShippingQuoteRequest,
  type AddressFormData,
  type CreatedOrder,
} from "../services/checkoutService";
import {
  applyVoucher,
  flashSaleShortageMessage,
  getCartPricingError,
  getVoucherError,
  previewCartPricing,
  quoteCart,
  toCheckoutItems,
  type CartPricing,
} from "../services/voucherService";
import { formatShippingMoney } from "../utils/shippingPolicy";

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
  const { user } = useAuth();
  const owner = user ? String(user.ma_tk) : "";
  if (owner && (items.length || hasCheckoutIntent(owner))) return <CheckoutContent owner={owner} key={owner} />;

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

function readOrderHold(key: string) {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function CheckoutContent({ owner }: { owner: string }) {
  const navigate = useNavigate();
  const { items, totalItems, clearCart, voucherCode, setVoucherCode } = useCart();
  const { quoteVersion } = useFlashSale();
  const checkoutItems = useMemo(() => toCheckoutItems(items), [items]);
  const lastPreview = useRef<{ items: typeof checkoutItems; code: string; pricing: CartPricing }>(null);
  const loadPricing = useCallback(async (signal: AbortSignal) => {
    const { pricing, voucherError } = await previewCartPricing(checkoutItems, voucherCode, signal);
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
  const legacyPricing = pendingReview?.pricing ?? preview?.pricing;
  const previewItems = new Map(legacyPricing?.chi_tiet.map((item) => [item.ma_bien_the, item]));
  const cartPriceChanged = legacyPricing && items.some((item) =>
    previewItems.get(item.variant.ma_bien_the)?.don_gia !== getProductPrice(item.product, item.variant));
  const priceNotice = pendingReview?.message ?? preview?.priceChangeMessage
    ?? (cartPriceChanged ? changedPriceMessage : undefined);

  const { data: book, loading, error: addressLoadError, retry: reloadAddresses } =
    useProductQuery(getMyAddresses, "Không thể tải địa chỉ giao hàng.");
  const addresses = book?.data ?? [];
  const useCatalog = book?.capabilities.schema_ready && book.capabilities.catalog_configured;
  const hasSingleDefault = addresses.filter((address) => Number(address.mac_dinh) === 1).length === 1;
  const [preferredAddressId, setPreferredAddressId] = useState<number>();
  const chosenAddress = addresses.find((address) => address.ma_dia_chi === preferredAddressId)
    ?? addresses.find((address) => Number(address.mac_dinh) === 1) ?? addresses[0];
  const selectedAddress = chosenAddress?.ma_dia_chi;
  const shippingEnabled = book?.capabilities.shipping_checkout_enabled === true;
  const requiresAddressUpdate = (shippingEnabled || book?.capabilities.require_standardized) && !chosenAddress?.is_standardized;
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const intent = useCheckoutIntent(owner);
  const cartKey = checkoutItems.map(item => item.ma_bien_the + ":" + item.so_luong).sort().join(",");
  const legacyHold = readOrderHold("eva_checkout_hold:" + owner + ":" + cartKey);
  const orderHold = intent.holding || Boolean(legacyHold);
  const [backendBlocked, setBackendBlocked] = useState(false);
  const [error, setError] = useState("");
  const [addressForm, setAddressForm] = useState<number | "new">();
  const addressFormRef = useRef<HTMLDivElement>(null);
  const editingAddress = addresses.find((address) => address.ma_dia_chi === addressForm);
  const shippingReady = shippingEnabled && book?.capabilities.shipping_checkout_ready === true && !backendBlocked;
  const shippingRequest = useMemo<ShippingQuoteRequest | null>(() => {
    if (!shippingReady || orderHold || loading || checkingPrice || !chosenAddress?.is_standardized || !preview) return null;
    return { ma_dia_chi: chosenAddress.ma_dia_chi, ma_voucher: preview.pricing.ma_voucher,
      items: [...checkoutItems].sort((a, b) => a.ma_bien_the - b.ma_bien_the) };
  }, [shippingReady, orderHold, loading, checkingPrice, chosenAddress, preview, checkoutItems]);
  const { state: shippingState, refresh: refreshShipping } = useCheckoutShippingQuote(shippingRequest);
  const banking = useBankingCheckout(shippingRequest);
  const [wantsBanking, setWantsBanking] = useState(false);
  const bankQuote = wantsBanking ? banking.quote : undefined;
  const usingBanking = Boolean(bankQuote);
  const bankPricing = bankQuote?.pricing;
  const formatExact = (value: string) => {
    const [whole, fraction] = value.split(".");
    return BigInt(whole).toLocaleString("vi-VN") + (fraction === "00" ? "" : "," + fraction) + " ₫";
  };
  const activeQuote = shippingState.status === "ready" ? shippingState.data : undefined;
  const pricing = shippingEnabled ? activeQuote?.pricing : legacyPricing;
  const displayPricing = pricing ?? legacyPricing;
  const freeShipping = bankQuote?.freeShipping ?? displayPricing?.free_shipping;
  const shippingFees = wantsBanking ? bankQuote?.shippingFees : activeQuote?.shipping_quote;
  const visibleShippingState = wantsBanking && banking.expired ? { status: "expired" as const } : shippingState;
  const shippingFeeLabel = shippingFees?.customer_fee === 0 ? "Miễn phí vận chuyển"
    : bankPricing ? formatExact(bankPricing.phi_van_chuyen)
    : !wantsBanking && !orderHold && pricing ? formatPrice(pricing.phi_van_chuyen) : "—";
  const voucher = (shippingEnabled ? preview?.pricing : legacyPricing)?.voucher;
  const pricedItems = new Map(displayPricing?.chi_tiet.map(item => [item.ma_bien_the, item]));
  const recheckShippingAvailability = () => { setBackendBlocked(false); reloadAddresses(); };
  const refreshQuotes = () => { refreshShipping(); banking.refreshQuote(); };

  useEffect(() => {
    if (addressForm !== undefined && book) addressFormRef.current?.scrollIntoView({ block: "nearest" });
  }, [addressForm, book]);

  const openAddressForm = (form: number | "new") => {
    setError("");
    setAddressForm(form);
  };

  const saveAddress = async (data: AddressFormData) => {
    const saved = editingAddress ? await updateAddress(editingAddress.ma_dia_chi, data) : await addAddress(data);
    setPreferredAddressId(saved.ma_dia_chi);
    setAddressForm(undefined);
    reloadAddresses();
  };

  const finishOrder = (order: CreatedOrder, clear = false, cartRevision?: string | null) => {
    if (!intent.isCurrentSession()) return;
    if (clear && localStorage.getItem("eva_cart_revision") === cartRevision &&
        localStorage.getItem("eva_cart") === JSON.stringify(items)) clearCart();
    notifyFlashSaleChanged();
    if (order.phuong_thuc === "BANKING") navigate(`/checkout/sepay/${order.ma_dh}`, { replace: true });
    else if (order.replayed || !clear) navigate(`/orders/${order.ma_dh}`, { replace: true });
    else navigate("/checkout/success", { replace: true, state: { order } });
  };

  const submitBanking = async () => {
    if (!shippingRequest || !bankQuote || bankQuote.expiry <= Date.now()) return;
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const cartRevision = localStorage.getItem("eva_cart_revision");
      const draft = { ...shippingRequest, phuong_thuc: "BANKING" as const, ghi_chu: note.trim(),
        quote_id: bankQuote.id, expected_pricing: bankQuote.pricing };
      const order = await intent.start(async (key, credential) => {
        const payment = await createBankingOrder(draft, key, credential);
        return { ma_dh: payment.orderId, phuong_thuc: "BANKING", tong_tien: draft.expected_pricing.tong_tien, trang_thai: "PENDING" };
      });
      if (order) finishOrder(order, true, cartRevision);
    } catch (failure) {
      const response = getCheckoutSubmissionError(failure);
      setError(response.message || "Chưa thể hoàn tất lượt đặt chuyển khoản. Vui lòng kiểm tra lượt đặt nếu hệ thống chưa xác nhận.");
      refreshQuotes();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const recoverOrder = async (retry: boolean) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const order = await (retry ? intent.retry() : intent.recover());
      if (order) finishOrder(order);
      else {
        setError("Lượt đặt trước đã kết thúc mà chưa ghi nhận đơn. Bạn có thể kiểm tra lại giỏ hàng và xác nhận lượt đặt mới.");
        retryPricing();
      }
    } catch (failure) {
      const response = getCheckoutSubmissionError(failure);
      setError(response.message || "Chưa thể xác nhận kết quả. Bạn có thể kiểm tra lại bằng cùng lượt đặt.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (orderHold) return;
    if (wantsBanking) {
      if (usingBanking) await submitBanking();
      return;
    }
    if (submittingRef.current) return;
    if (!selectedAddress) {
      setError("Vui lòng chọn địa chỉ giao hàng.");
      return;
    }
    if (requiresAddressUpdate) {
      openAddressForm(selectedAddress);
      return;
    }
    if (!pricing || checkingPrice || loading) return;

    if (shippingEnabled && (!shippingReady || !activeQuote ||
        Date.parse(activeQuote.shipping_quote.expires_at) <= Date.now())) {
      setError("Vui lòng cập nhật báo giá vận chuyển trước khi đặt hàng.");
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const cartRevision = localStorage.getItem("eva_cart_revision");
      let latest = pricing;
      if (!shippingEnabled) {
        latest = pricing.voucher
          ? await applyVoucher(pricing.voucher.ma_code, checkoutItems)
          : await quoteCart(checkoutItems);
        if (!samePricing(pricing, latest)) {
          setReview({ source: preview, pricing: latest, message: quoteChangeMessage(pricing, latest) });
          return;
        }
      }

      if (localStorage.getItem("eva_cart_revision") !== cartRevision) {
        setError("Giỏ hàng vừa thay đổi. Vui lòng kiểm tra lại trước khi đặt.");
        return;
      }
      const order = await intent.start((key, credential) => createCheckoutOrder({
        ma_dia_chi: selectedAddress,
        ghi_chu: note.trim(),
        items: checkoutItems,
        ma_voucher: latest.ma_voucher,
        ...(activeQuote && { quote_id: activeQuote.shipping_quote.quote_id }),
        expected_pricing: {
          tam_tinh: latest.tam_tinh,
          tien_giam: latest.tien_giam,
          phi_van_chuyen: latest.phi_van_chuyen,
          tong_tien: latest.tong_tien,
          chi_tiet: latest.chi_tiet.map(({ ma_bien_the, so_luong, don_gia, ma_flash_sale }) => ({
            ma_bien_the, so_luong, don_gia, ma_flash_sale,
          })),
        },
      }, key, credential));

      if (order) finishOrder(order, !order.replayed, cartRevision);
    } catch (err) {
      const failure = getCheckoutSubmissionError(err);
      if (addressUpdateRequired(err)) {
        setAddressForm(selectedAddress);
        setError(getAddressError(err, "Vui lòng cập nhật địa chỉ nhận hàng trước khi đặt hàng."));
        reloadAddresses();
      } else if (failure.shippingNotReady) {
        setBackendBlocked(true);
        setError(failure.message || "Vận chuyển GHN chưa sẵn sàng.");
        reloadAddresses();
      } else if (shippingEnabled && (failure.needsNewQuote || getUpdatedCheckoutPricing(err))) {
        setError(failure.message || "Báo giá hoặc khuyến mãi đã thay đổi. Vui lòng kiểm tra tổng tiền trước khi xác nhận lại.");
        // Refresh the voucher and item prices before obtaining a new GHN quote.
        retryPricing();
      } else if (isAxiosError(err) && err.response?.status === 409 && err.response.data?.code === "CHECKOUT_IDEMPOTENCY_CONFLICT") {
        setError("Nội dung lượt đặt đã thay đổi. Hãy kiểm tra kết quả của lượt đặt trước khi tiếp tục.");
      } else {
        const updated = shippingEnabled ? undefined : getUpdatedCheckoutPricing(err);
        if (updated) {
          setReview({ source: preview, pricing: updated.pricing, message: updated.message ?? changedPriceMessage });
        } else {
          setError(getVoucherError(err, "Không thể đặt hàng. Vui lòng thử lại."));
          retryPricing();
        }
      }
    } finally {
      submittingRef.current = false;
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
        {orderHold && <div className="checkout-error checkout-order-hold" role="alert">
          <p>{intent.holding ? "Có lượt đặt đang chờ xác nhận. Giỏ hàng của bạn vẫn được giữ." : legacyHold}</p>
          {intent.canRetry && <button type="button" disabled={submitting} onClick={() => void recoverOrder(true)}>Gửi lại cùng lượt đặt</button>}
          {intent.holding && <button type="button" disabled={submitting} onClick={() => void recoverOrder(false)}>Kiểm tra lượt đặt</button>}
          <Link to="/my-orders">Xem lịch sử đơn hàng</Link>
        </div>}

        {loading ? (
          <div className="checkout-loading">Đang tải thông tin thanh toán...</div>
        ) : addressLoadError ? (
          <div className="checkout-error" role="alert">
            {addressLoadError} <button type="button" className="address-text-button" onClick={reloadAddresses}>Thử lại</button>
          </div>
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
                    disabled={submitting}
                    onClick={() => openAddressForm("new")}
                  >
                    <Plus size={16} />
                    Thêm địa chỉ mới
                  </button>

                  <Link to="/addresses" className="checkout-manage-address-link">
                    Quản lý sổ địa chỉ
                  </Link>
                </div>

                {book?.capabilities.schema_ready && !book.capabilities.catalog_configured && (
                  <p className="address-form-note" role="status">Danh mục địa chỉ GHN chưa được cấu hình.</p>
                )}

                {book && (addressForm === "new" || editingAddress) && (
                  <div className="checkout-new-address-form" ref={addressFormRef}>
                    <h3>{editingAddress ? "Cập nhật địa chỉ giao hàng" : "Thông tin địa chỉ mới"}</h3>
                    <ShippingAddressForm key={addressForm} address={editingAddress} capabilities={book.capabilities}
                      defaultAddress={addresses.length === 0} hasSingleDefault={hasSingleDefault}
                      onSave={saveAddress} onCancel={() => setAddressForm(undefined)} />
                  </div>
                )}

                {addresses.length === 0 ? (
                  <div className="checkout-no-address">
                    <p>Bạn chưa có địa chỉ giao hàng.</p>
                    <span>Hãy thêm địa chỉ mới để tiếp tục đặt hàng.</span>
                  </div>
                ) : (
                  <div className="checkout-address-list">
                    {addresses.map((address) => (
                      <div key={address.ma_dia_chi}
                        className={"checkout-address-card" + (selectedAddress === address.ma_dia_chi ? " selected" : "")}>
                        <label className="checkout-address-choice">
                          <input type="radio" name="shipping-address"
                            checked={selectedAddress === address.ma_dia_chi}
                            disabled={submitting}
                            onChange={() => { setPreferredAddressId(address.ma_dia_chi); setError(""); }} />
                          <span className="checkout-address-info">
                            <span className="checkout-address-name">
                              <strong>{address.nguoi_nhan}</strong>
                              <span>{address.so_dien_thoai}</span>
                              {Number(address.mac_dinh) === 1 && <small>Mặc định</small>}
                              {useCatalog && !address.is_standardized && (
                                <small className="address-update-badge">Cần cập nhật địa chỉ</small>
                              )}
                            </span>
                            <span className="checkout-address-text">{formatShippingAddress(address)}</span>
                          </span>
                        </label>
                        <button type="button" className="address-text-button checkout-update-address" disabled={submitting}
                          onClick={() => openAddressForm(address.ma_dia_chi)}>
                          {useCatalog && !address.is_standardized ? "Cập nhật địa chỉ" : "Sửa địa chỉ"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="checkout-section">
                <div className="checkout-section-heading">
                  <Truck size={20} />
                  <h2>Phương thức thanh toán</h2>
                </div>

                <label className={`checkout-payment-card ${!wantsBanking ? "selected" : ""}`}>
                  <input type="radio" name="payment-method" checked={!wantsBanking}
                    disabled={submitting || orderHold} onChange={() => setWantsBanking(false)} />
                  <div>
                    <strong>Thanh toán khi nhận hàng (COD)</strong>
                    <p>Thanh toán bằng tiền mặt khi nhận được sản phẩm.</p>
                  </div>
                </label>
                {(banking.quote || wantsBanking) && (
                  <label className={`checkout-payment-card ${usingBanking ? "selected" : ""}`}>
                    <input type="radio" name="payment-method" checked={wantsBanking}
                      disabled={submitting || orderHold || !banking.quote} onChange={() => setWantsBanking(true)} />
                    <div><strong>Chuyển khoản VietQR</strong><p>Nhận mã thanh toán riêng sau khi đặt hàng.</p></div>
                  </label>
                )}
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

              <VoucherEntry code={voucherCode} voucher={voucher} error={preview?.voucherError}
                disabled={submitting || !!orderHold} checking={checkingPrice} onChange={code => {
                if (submittingRef.current || orderHold) return;
                setError("");
                setReview(undefined);
                if (code === voucherCode) retryPricing();
                else setVoucherCode(code);
              }} />

              {checkingPrice && <p className="checkout-price-notice" role="status">Đang kiểm tra giá và tồn kho…</p>}
              {pricingError && (
                <div className="checkout-price-notice" role="alert">
                  <p>{pricingError}</p>
                  <button type="button" onClick={retryPricing}>Kiểm tra lại</button>
                </div>
              )}
              {priceNotice && <p className="checkout-price-notice" role="status">{priceNotice}</p>}
              {displayPricing?.flash_sale_shortages.map((shortage) => (
                <p key={shortage.ma_flash_sale} className="checkout-price-notice" role="status">
                  {flashSaleShortageMessage(shortage)}
                </p>
              ))}

              {shippingEnabled && freeShipping && (!shippingFees || freeShipping.remaining > 0) &&
                <FreeShippingNotice {...freeShipping} />}

              {shippingEnabled && <CheckoutShippingPanel state={visibleShippingState} ready={shippingReady}
                held={!!orderHold} submitting={submitting} hasAddress={!!selectedAddress}
                needsAddressUpdate={!!requiresAddressUpdate} onRetry={refreshQuotes}
                onRecheckAvailability={recheckShippingAvailability} />}

              <div className="checkout-summary-row">
                <span>Tạm tính ({totalItems} sản phẩm)</span>
                <strong>{bankPricing ? formatExact(bankPricing.tam_tinh) : displayPricing ? formatPrice(displayPricing.tam_tinh) : "—"}</strong>
              </div>

              <div className="checkout-summary-row">
                <span>Tiền giảm từ voucher</span>
                <strong>{bankPricing ? formatExact(bankPricing.tien_giam) : displayPricing ? (displayPricing.tien_giam ? "−" + formatPrice(displayPricing.tien_giam) : formatPrice(0)) : "—"}</strong>
              </div>

              <div className="checkout-summary-row">
                <span>Phí vận chuyển</span>
                <span className="checkout-shipping-amount">
                  <strong>{shippingFeeLabel}</strong>
                  {shippingFees && shippingFees.merchant_subsidy > 0 && <>
                    <del aria-label="Báo giá GHN">{formatShippingMoney(shippingFees.fee)}</del>
                    <small>Cửa hàng hỗ trợ {formatShippingMoney(shippingFees.merchant_subsidy)}</small>
                  </>}
                </span>
              </div>

              <div className="checkout-summary-total">
                <span>Tổng thanh toán</span>
                <strong>{bankPricing ? formatExact(bankPricing.tong_tien) : wantsBanking || orderHold ? "—" : pricing ? formatPrice(pricing.tong_tien) : "—"}</strong>
              </div>

              <button
                type="button"
                className="checkout-submit"
                onClick={handleSubmit}
                disabled={
                  submitting ||
                  !!orderHold ||
                  checkingPrice ||
                  (wantsBanking ? !bankPricing : !pricing) ||
                  addresses.length === 0 ||
                  !selectedAddress ||
                  requiresAddressUpdate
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

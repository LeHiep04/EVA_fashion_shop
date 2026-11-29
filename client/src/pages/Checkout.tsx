
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, MapPin, ShoppingBag, Truck, Plus, Save } from "lucide-react";
import { useCart } from "../contexts/useCart";
import { formatPrice } from "../services/productService";
import {
  createCheckoutOrder,
  getMyAddresses,
  addAddress,
  type ShippingAddress,
  type AddressFormData,
} from "../services/checkoutService";

import "../styles/checkout.css";

function Checkout() {
  const navigate = useNavigate();
  const { items, totalItems, totalPrice, clearCart } = useCart();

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
 
  const handleAddAddress = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      setSavingAddress(true);
      setError("");

      await addAddress(newAddress);

      const data = await getMyAddresses();
      setAddresses(data);

      // Tìm địa chỉ vừa thêm để tự động chọn.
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
        items: items.map((item) => ({
          ma_bien_the: item.variant.ma_bien_the,
          so_luong: item.quantity,
        })),
      });

      // Chỉ xóa giỏ hàng sau khi backend xác nhận tạo đơn thành công.
      clearCart();

      navigate("/checkout/success", {
        replace: true,
        state: { order },
      });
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
                  const price = Number(
                    item.variant.gia_rieng ??
                      item.product.gia_khuyen_mai ??
                      item.product.gia
                  );

                  return (
                    <div
                      className="checkout-product"
                      key={item.variant.ma_bien_the}
                    >
                      <div className="checkout-product-info">
                        <strong>{item.product.ten_sp}</strong>
                        <span>
                          {item.quantity} sản phẩm
                        </span>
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
                <span>Phí vận chuyển</span>
                <strong>Miễn phí</strong>
              </div>

              <div className="checkout-summary-total">
                <span>Tổng thanh toán</span>
                <strong>{formatPrice(totalPrice)}</strong>
              </div>

              <button
                type="button"
                className="checkout-submit"
                onClick={handleSubmit}
                disabled={
                  submitting ||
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

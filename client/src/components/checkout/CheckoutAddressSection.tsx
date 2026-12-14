/**
 * [File]: CheckoutAddressSection.tsx
 * [Khu vực]: Component Thanh toán
 * [Mô tả]: Khối chọn địa chỉ có sẵn hoặc thêm nhanh địa chỉ mới ngay trong trang Checkout
 * [Hàm / Thành phần chính]: CheckoutAddressSection
 */
import { Link } from "react-router-dom";
import { MapPin, Plus, Save } from "lucide-react";
import type { AddressFormData, ShippingAddress } from "../../services/checkoutService";
import AddressMapPicker, {
  type AddressMapResult,
} from "../common/AddressMapPicker";

interface CheckoutAddressSectionProps {
  addresses: ShippingAddress[];
  selectedAddress: number | null;
  onSelectAddress: (id: number) => void;
  showAddressForm: boolean;
  onToggleAddressForm: () => void;
  newAddress: AddressFormData;
  onChangeNewAddress: (next: AddressFormData) => void;
  onMapSelect: (result: AddressMapResult) => void;
  onSubmitNewAddress: (event: React.FormEvent<HTMLFormElement>) => void;
  savingAddress: boolean;
}

export default function CheckoutAddressSection({
  addresses,
  selectedAddress,
  onSelectAddress,
  showAddressForm,
  onToggleAddressForm,
  newAddress,
  onChangeNewAddress,
  onMapSelect,
  onSubmitNewAddress,
  savingAddress,
}: CheckoutAddressSectionProps) {
  return (
    <section className="checkout-section">
      <div className="checkout-section-heading">
        <MapPin size={20} />
        <h2>Địa chỉ giao hàng</h2>
      </div>

      <div className="checkout-address-actions">
        <button
          type="button"
          className="checkout-add-address-btn"
          onClick={onToggleAddressForm}
        >
          <Plus size={16} />
          {showAddressForm ? "Đóng biểu mẫu" : "Thêm địa chỉ mới"}
        </button>

        <Link to="/addresses" className="checkout-manage-address-link">
          Quản lý sổ địa chỉ
        </Link>
      </div>

      {showAddressForm && (
        <form className="checkout-new-address-form" onSubmit={onSubmitNewAddress}>
          <h3>Thông tin địa chỉ mới</h3>

          <AddressMapPicker
            syncAddress={[
              newAddress.dia_chi_chi_tiet,
              newAddress.phuong_xa,
              newAddress.quan_huyen,
              newAddress.tinh_thanh,
            ]
              .filter(Boolean)
              .join(", ")}
            onAddressSelect={onMapSelect}
          />

          <div className="checkout-address-form-grid">
            <input
              type="text"
              placeholder="Tên người nhận"
              value={newAddress.nguoi_nhan}
              onChange={(event) =>
                onChangeNewAddress({ ...newAddress, nguoi_nhan: event.target.value })
              }
              required
            />

            <input
              type="tel"
              placeholder="Số điện thoại"
              value={newAddress.so_dien_thoai}
              onChange={(event) =>
                onChangeNewAddress({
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
                onChangeNewAddress({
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
                onChangeNewAddress({ ...newAddress, phuong_xa: event.target.value })
              }
              required
            />

            <input
              type="text"
              placeholder="Quận / Huyện (không bắt buộc)"
              value={newAddress.quan_huyen}
              onChange={(event) =>
                onChangeNewAddress({ ...newAddress, quan_huyen: event.target.value })
              }
            />

            <input
              type="text"
              placeholder="Tỉnh / Thành phố"
              value={newAddress.tinh_thanh}
              onChange={(event) =>
                onChangeNewAddress({ ...newAddress, tinh_thanh: event.target.value })
              }
              required
            />
          </div>

          <label className="checkout-default-address">
            <input
              type="checkbox"
              checked={newAddress.mac_dinh}
              onChange={(event) =>
                onChangeNewAddress({ ...newAddress, mac_dinh: event.target.checked })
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
                onChange={() => onSelectAddress(address.ma_dia_chi)}
              />

              <div className="checkout-address-info">
                <div className="checkout-address-name">
                  <strong>{address.nguoi_nhan}</strong>
                  <span>{address.so_dien_thoai}</span>
                  {Number(address.mac_dinh) === 1 && <small>Mặc định</small>}
                </div>

                <p>
                  {address.dia_chi_chi_tiet}, {address.phuong_xa}, {address.quan_huyen},{" "}
                  {address.tinh_thanh}
                </p>
              </div>
            </label>
          ))}
        </div>
      )}
    </section>
  );
}

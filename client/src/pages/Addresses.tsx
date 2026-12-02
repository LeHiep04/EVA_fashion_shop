
import { useState } from "react";
import { MapPin, Plus, Pencil, Trash2, Star, X } from "lucide-react";
import ShippingAddressForm from "../components/common/ShippingAddressForm";
import { useProductQuery } from "../hooks/useProductQuery";
import {
  getMyAddresses, addAddress, updateAddress, deleteAddress, setDefaultAddress,
  formatShippingAddress, getAddressError, type ShippingAddress, type AddressFormData,
} from "../services/checkoutService";

const Addresses = () => {
  const { data: book, loading, error: loadError, retry: reloadAddresses } =
    useProductQuery(getMyAddresses, "Không thể tải danh sách địa chỉ.");
  const addresses = book?.data ?? [];
  const useCatalog = book?.capabilities.schema_ready && book.capabilities.catalog_configured;
  const hasSingleDefault = addresses.filter((address) => Number(address.mac_dinh) === 1).length === 1;
  const [form, setForm] = useState<{ address?: ShippingAddress }>();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const openForm = (address?: ShippingAddress) => {
    setError("");
    setSuccess("");
    setForm({ address });
  };

  const saveAddress = async (data: AddressFormData) => {
    if (form?.address) {
      await updateAddress(form.address.ma_dia_chi, data);
      setSuccess("Cập nhật địa chỉ thành công.");
    } else {
      await addAddress(data);
      setSuccess("Thêm địa chỉ thành công.");
    }
    setForm(undefined);
    reloadAddresses();
  };

  const handleDelete = async (id: number) => {
    const confirmed = window.confirm(
      "Bạn có chắc muốn xóa địa chỉ này không?"
    );

    if (!confirmed) return;

    try {
      setError("");
      setSuccess("");

      await deleteAddress(id);
      setSuccess("Đã xóa địa chỉ.");
      reloadAddresses();
    } catch (err) {
      setError(
        getAddressError(err, "Không thể xóa địa chỉ.")
      );
    }
  };

  const handleSetDefault = async (id: number) => {
    try {
      setError("");
      setSuccess("");

      await setDefaultAddress(id);
      setSuccess("Đã đặt địa chỉ mặc định.");
      reloadAddresses();
    } catch (err) {
      setError(
        getAddressError(err, "Không thể đặt địa chỉ mặc định.")
      );
    }
  };

  return (
    <main className="addresses-page">
      <div className="addresses-container">
        <div className="addresses-heading">
          <div>
            <span className="addresses-eyebrow">TÀI KHOẢN CỦA TÔI</span>
            <h1>Sổ địa chỉ</h1>
            <p>Quản lý địa chỉ nhận hàng của bạn tại đây.</p>
          </div>

          <button
            type="button"
            className="address-add-button"
            disabled={!book}
            onClick={() => openForm()}
          >
            <Plus size={18} />
            Thêm địa chỉ
          </button>
        </div>

        {success && (
          <div className="address-message address-message-success">
            {success}
          </div>
        )}

        {error && (
          <div className="address-message address-message-error">
            {error}
          </div>
        )}

        {book?.capabilities.schema_ready && !book.capabilities.catalog_configured && (
          <p className="address-form-note" role="status">Danh mục địa chỉ GHN chưa được cấu hình.</p>
        )}

        {form && book && (
          <section className="address-form-card">
            <div className="address-form-heading">
              <h2>{form.address ? "Chỉnh sửa địa chỉ" : "Thêm địa chỉ mới"}</h2>
              <button type="button" className="address-close-button" onClick={() => setForm(undefined)}
                aria-label="Đóng biểu mẫu">
                <X size={20} />
              </button>
            </div>

            <ShippingAddressForm key={form.address?.ma_dia_chi ?? "new"}
              address={form.address} capabilities={book.capabilities} defaultAddress={addresses.length === 0}
              hasSingleDefault={hasSingleDefault}
              onSave={saveAddress} onCancel={() => setForm(undefined)} />
          </section>
        )}

        <section className="address-list-section">
          <div className="address-list-heading">
            <h2>Địa chỉ giao hàng</h2>
            <span>{addresses.length} địa chỉ</span>
          </div>

          {loading ? (
            <div className="address-empty">
              Đang tải danh sách địa chỉ...
            </div>
          ) : loadError ? (
            <div className="address-empty" role="alert">
              <p>{loadError}</p>
              <button type="button" onClick={reloadAddresses}>Thử lại</button>
            </div>
          ) : addresses.length === 0 ? (
            <div className="address-empty">
              <MapPin size={38} />
              <h3>Chưa có địa chỉ giao hàng</h3>
              <p>Thêm địa chỉ để thuận tiện hơn khi đặt hàng.</p>
              <button type="button" onClick={() => openForm()}>
                <Plus size={17} />
                Thêm địa chỉ đầu tiên
              </button>
            </div>
          ) : (
            <div className="address-list">
              {addresses.map((address) => (
                <article
                  className="address-card"
                  key={address.ma_dia_chi}
                >
                  <div className="address-card-main">
                    <div className="address-card-icon">
                      <MapPin size={21} />
                    </div>

                    <div className="address-card-info">
                      <div className="address-recipient">
                        <strong>{address.nguoi_nhan}</strong>
                        <span>{address.so_dien_thoai}</span>

                        {Number(address.mac_dinh) === 1 && (
                          <span className="address-default-badge">
                            <Star size={13} />
                            Mặc định
                          </span>
                        )}
                      </div>

                      <p>{formatShippingAddress(address)}</p>
                      {useCatalog && !address.is_standardized && (
                        <small className="address-update-badge">Cần cập nhật địa chỉ</small>
                      )}
                    </div>
                  </div>

                  <div className="address-card-actions">
                    {Number(address.mac_dinh) !== 1 && (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(address.ma_dia_chi)}
                      >
                        <Star size={15} />
                        Đặt mặc định
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openForm(address)}
                    >
                      <Pencil size={15} />
                      Sửa
                    </button>

                    <button
                      type="button"
                      className="address-delete-button"
                      onClick={() => handleDelete(address.ma_dia_chi)}
                    >
                      <Trash2 size={15} />
                      Xóa
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
};

export default Addresses;

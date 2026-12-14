/**
 * [File]: Addresses.tsx
 * [Khu vực]: Trang Khách hàng (Đăng nhập)
 * [Mô tả]: Trang sổ địa chỉ: thêm/sửa/xóa/đặt mặc định kèm đồng bộ bản đồ Leaflet 2 chiều
 * [Hàm / Thành phần chính]: Addresses, fetchAddresses, data, openAddForm, openEditForm, handleChange, handleMapSelect, handleSubmit
 */

import { useEffect, useState } from "react";
import {
  MapPin,
  Plus,
  Pencil,
  Trash2,
  Star,
  X,
  Save,
} from "lucide-react";

import {
  getMyAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
  type ShippingAddress,
  type AddressFormData,
} from "../services/checkoutService";

import AddressMapPicker, {
  type AddressMapResult,
} from "../components/common/AddressMapPicker";

import "../styles/addresses.css";

const initialForm: AddressFormData = {
  nguoi_nhan: "",
  so_dien_thoai: "",
  dia_chi_chi_tiet: "",
  phuong_xa: "",
  quan_huyen: "",
  tinh_thanh: "",
  mac_dinh: false,
};

const Addresses = () => {
  const [addresses, setAddresses] = useState<ShippingAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<AddressFormData>(initialForm);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchAddresses = async () => {
    try {
        const data = await getMyAddresses();

        setAddresses(data);
        setError("");
    } catch (err) {
        setError(
        err instanceof Error
            ? err.message
            : "Không thể tải danh sách địa chỉ."
        );
    } finally {
        setLoading(false);
    }
    };

    useEffect(() => {
    void Promise.resolve().then(() => fetchAddresses());
    }, []);

  const openAddForm = () => {
    setEditingId(null);
    setForm({
      ...initialForm,
      mac_dinh: addresses.length === 0,
    });
    setError("");
    setSuccess("");
    setShowForm(true);
  };

  const openEditForm = (address: ShippingAddress) => {
    setEditingId(address.ma_dia_chi);
    setForm({
      nguoi_nhan: address.nguoi_nhan,
      so_dien_thoai: address.so_dien_thoai,
      dia_chi_chi_tiet: address.dia_chi_chi_tiet,
      phuong_xa: address.phuong_xa,
      quan_huyen: address.quan_huyen,
      tinh_thanh: address.tinh_thanh,
      mac_dinh: Boolean(address.mac_dinh),
    });
    setError("");
    setSuccess("");
    setShowForm(true);
  };

  const handleChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const { name, value, type, checked } = event.target;

    setForm((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleMapSelect = (geo: AddressMapResult) => {
    setForm((prev) => ({
      ...prev,
      dia_chi_chi_tiet: geo.dia_chi_chi_tiet || prev.dia_chi_chi_tiet,
      phuong_xa: geo.phuong_xa || prev.phuong_xa,
      quan_huyen: geo.quan_huyen || prev.quan_huyen,
      tinh_thanh: geo.tinh_thanh || prev.tinh_thanh,
    }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      if (editingId !== null) {
        await updateAddress(editingId, form);
        setSuccess("Cập nhật địa chỉ thành công.");
      } else {
        await addAddress(form);
        setSuccess("Thêm địa chỉ thành công.");
      }

      setShowForm(false);
      setEditingId(null);
      setForm(initialForm);
      await fetchAddresses();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Có lỗi xảy ra."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    const confirmed = window.confirm(
      "Mày có chắc muốn xóa địa chỉ này không?"
    );

    if (!confirmed) return;

    try {
      setError("");
      setSuccess("");

      await deleteAddress(id);
      setSuccess("Đã xóa địa chỉ.");
      await fetchAddresses();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể xóa địa chỉ."
      );
    }
  };

  const handleSetDefault = async (id: number) => {
    try {
      setError("");
      setSuccess("");

      await setDefaultAddress(id);
      setSuccess("Đã đặt địa chỉ mặc định.");
      await fetchAddresses();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể đặt địa chỉ mặc định."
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
            <p>Quản lý địa chỉ nhận hàng của mày tại đây.</p>
          </div>

          <button
            type="button"
            className="address-add-button"
            onClick={openAddForm}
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

        {showForm && (
          <section className="address-form-card">
            <div className="address-form-heading">
              <div>
                <h2>
                  {editingId !== null ? "Chỉnh sửa địa chỉ" : "Thêm địa chỉ mới"}
                </h2>
                <p>Nhập đầy đủ thông tin giao hàng.</p>
              </div>

              <button
                type="button"
                className="address-close-button"
                onClick={() => setShowForm(false)}
                aria-label="Đóng biểu mẫu"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <AddressMapPicker
                syncAddress={[
                  form.dia_chi_chi_tiet,
                  form.phuong_xa,
                  form.quan_huyen,
                  form.tinh_thanh,
                ]
                  .filter(Boolean)
                  .join(", ")}
                onAddressSelect={handleMapSelect}
              />

              <div className="address-form-grid">
                <label>
                  Người nhận
                  <input
                    name="nguoi_nhan"
                    value={form.nguoi_nhan}
                    onChange={handleChange}
                    placeholder="Họ và tên người nhận"
                    required
                  />
                </label>

                <label>
                  Số điện thoại
                  <input
                    name="so_dien_thoai"
                    value={form.so_dien_thoai}
                    onChange={handleChange}
                    placeholder="Số điện thoại"
                    required
                  />
                </label>

                <label className="address-field-full">
                  Địa chỉ chi tiết
                  <input
                    name="dia_chi_chi_tiet"
                    value={form.dia_chi_chi_tiet}
                    onChange={handleChange}
                    placeholder="Số nhà, tên đường..."
                    required
                  />
                </label>

                <label>
                  Phường / Xã
                  <input
                    name="phuong_xa"
                    value={form.phuong_xa}
                    onChange={handleChange}
                    placeholder="Phường / Xã"
                    required
                  />
                </label>

                <label>
                  Quận / Huyện
                  <input
                    name="quan_huyen"
                    value={form.quan_huyen}
                    onChange={handleChange}
                    placeholder="Quận / Huyện (không bắt buộc)"
                  />
                </label>

                <label className="address-field-full">
                  Tỉnh / Thành phố
                  <input
                    name="tinh_thanh"
                    value={form.tinh_thanh}
                    onChange={handleChange}
                    placeholder="Tỉnh / Thành phố"
                    required
                  />
                </label>
              </div>

              <label className="address-default-checkbox">
                <input
                  type="checkbox"
                  name="mac_dinh"
                  checked={form.mac_dinh}
                  onChange={handleChange}
                />
                Đặt làm địa chỉ mặc định
              </label>

              <div className="address-form-actions">
                <button
                  type="button"
                  className="address-cancel-button"
                  onClick={() => setShowForm(false)}
                >
                  Hủy
                </button>

                <button
                  type="submit"
                  className="address-save-button"
                  disabled={saving}
                >
                  <Save size={17} />
                  {saving ? "Đang lưu..." : "Lưu địa chỉ"}
                </button>
              </div>
            </form>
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
          ) : addresses.length === 0 ? (
            <div className="address-empty">
              <MapPin size={38} />
              <h3>Chưa có địa chỉ giao hàng</h3>
              <p>Thêm địa chỉ để thuận tiện hơn khi đặt hàng.</p>
              <button type="button" onClick={openAddForm}>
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

                        {Boolean(address.mac_dinh) && (
                          <span className="address-default-badge">
                            <Star size={13} />
                            Mặc định
                          </span>
                        )}
                      </div>

                      <p>
                        {address.dia_chi_chi_tiet}, {address.phuong_xa},{" "}
                        {address.quan_huyen}, {address.tinh_thanh}
                      </p>
                    </div>
                  </div>

                  <div className="address-card-actions">
                    {!address.mac_dinh && (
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
                      onClick={() => openEditForm(address)}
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

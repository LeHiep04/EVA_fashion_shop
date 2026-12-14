/**
 * [File]: AdminSettings.tsx
 * [Khu vực]: Admin Page
 * [Mô tả]: Trang cài đặt thương hiệu (tên shop, logo, header/footer) đồng bộ tức thì StoreSettingsContext
 * [Hàm / Thành phần chính]: normalizeSettings, AdminSettings, fileInputRef, loadSettings, data, handleFieldChange, handleFileChange, file
 */
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_STORE_SETTINGS,
  getAdminStoreSettings,
  updateAdminStoreSettings,
  type StoreSettings,
} from "../../services/settingsService";
import { useStoreSettings } from "../../contexts/store-settings-context";
import "../styles/settings.css";

function normalizeSettings(data?: Partial<StoreSettings> | null): StoreSettings {
  return {
    ...DEFAULT_STORE_SETTINGS,
    id: data?.id ?? DEFAULT_STORE_SETTINGS.id,
    ten_thuong_hieu: data?.ten_thuong_hieu ?? DEFAULT_STORE_SETTINGS.ten_thuong_hieu,
    tagline: data?.tagline ?? DEFAULT_STORE_SETTINGS.tagline,
    mo_ta: data?.mo_ta ?? "",
    url_logo: data?.url_logo ?? "",
    duong_dan_logo_local: data?.duong_dan_logo_local ?? "",
    email_lien_he: data?.email_lien_he ?? "",
    so_dien_thoai: data?.so_dien_thoai ?? "",
    dia_chi: data?.dia_chi ?? "",
    thong_bao_header: data?.thong_bao_header ?? "",
    copyright_footer: data?.copyright_footer ?? "",
    ngay_cap_nhat: data?.ngay_cap_nhat,
  };
}

function AdminSettings() {
  const { setSettings: syncGlobalSettings } = useStoreSettings();
  const [form, setForm] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [selectedLogoFile, setSelectedLogoFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;

    async function loadSettings() {
      try {
        setLoading(true);
        const data = await getAdminStoreSettings();
        if (mounted && data) {
          setForm(normalizeSettings(data));
        }
      } catch (err) {
        if (mounted) {
          setMessage({
            type: "error",
            text:
              err instanceof Error
                ? err.message
                : "Không thể tải cài đặt cửa hàng. Vui lòng kiểm tra server.",
          });
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void loadSettings();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const handleFieldChange = (field: keyof StoreSettings, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setSelectedLogoFile(null);
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
        setLocalPreviewUrl("");
      }
      return;
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      setMessage({
        type: "error",
        text: "Chỉ hỗ trợ định dạng ảnh JPG, PNG hoặc WEBP.",
      });
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setMessage({
        type: "error",
        text: "Dung lượng logo tối đa là 5 MB.",
      });
      event.target.value = "";
      return;
    }

    setMessage(null);
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
    }
    setSelectedLogoFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearLogo = () => {
    setSelectedLogoFile(null);
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl("");
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setForm((prev) => ({ ...prev, url_logo: "" }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage(null);

    if (!(form.ten_thuong_hieu ?? "").trim()) {
      setMessage({
        type: "error",
        text: "Tên thương hiệu không được để trống.",
      });
      return;
    }

    try {
      setSaving(true);
      const formData = new FormData();
      formData.append("ten_thuong_hieu", (form.ten_thuong_hieu ?? "").trim());
      formData.append("tagline", (form.tagline ?? "").trim());
      formData.append("mo_ta", (form.mo_ta ?? "").trim());
      formData.append("url_logo", (form.url_logo ?? "").trim());
      formData.append("email_lien_he", (form.email_lien_he ?? "").trim());
      formData.append("so_dien_thoai", (form.so_dien_thoai ?? "").trim());
      formData.append("dia_chi", (form.dia_chi ?? "").trim());
      formData.append("thong_bao_header", (form.thong_bao_header ?? "").trim());
      formData.append("copyright_footer", (form.copyright_footer ?? "").trim());

      if (selectedLogoFile) {
        formData.append("logo", selectedLogoFile);
      }

      const result = await updateAdminStoreSettings(formData);
      const updated = normalizeSettings(result.data);

      setForm(updated);
      syncGlobalSettings(updated);
      setSelectedLogoFile(null);
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
        setLocalPreviewUrl("");
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      setMessage({
        type: "success",
        text: result.message || "Đã lưu cài đặt cửa hàng thành công.",
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Lưu cài đặt thất bại. Vui lòng thử lại.",
      });
    } finally {
      setSaving(false);
    }
  };

  const effectiveLogoPreview = localPreviewUrl || (form.url_logo ?? "").trim();

  return (
    <div className="admin-settings-page">
      <div className="admin-settings-header">
        <h1>Cài đặt cửa hàng</h1>
        <p>Thông tin thương hiệu, Header và Footer trên trang cửa hàng.</p>
      </div>

      {message && (
        <div className={`admin-settings-notice ${message.type === "error" ? "error" : ""}`}>
          {message.text}
        </div>
      )}

      <div className="admin-settings-card">
        {loading ? (
          <p className="settings-helper">Đang tải thông tin cài đặt...</p>
        ) : (
          <form className="admin-settings-form" onSubmit={handleSubmit}>
            <div className="settings-grid-2">
              <div className="settings-field">
                <label htmlFor="setting-brand-name">Tên thương hiệu</label>
                <input
                  id="setting-brand-name"
                  type="text"
                  value={form.ten_thuong_hieu}
                  onChange={(e) => handleFieldChange("ten_thuong_hieu", e.target.value)}
                  placeholder="EVA"
                  required
                />
              </div>

              <div className="settings-field">
                <label htmlFor="setting-tagline">Tagline</label>
                <input
                  id="setting-tagline"
                  type="text"
                  value={form.tagline}
                  onChange={(e) => handleFieldChange("tagline", e.target.value)}
                  placeholder="Thanh lịch & phong cách"
                />
              </div>
            </div>

            <div className="settings-field">
              <label htmlFor="setting-description">Mô tả cửa hàng</label>
              <textarea
                id="setting-description"
                value={form.mo_ta}
                onChange={(e) => handleFieldChange("mo_ta", e.target.value)}
                placeholder="Tôn vinh vẻ đẹp riêng của bạn qua từng phong cách."
              />
            </div>

            <div className="settings-field">
              <label htmlFor="setting-logo-url">URL logo</label>
              <input
                id="setting-logo-url"
                type="text"
                value={form.url_logo}
                onChange={(e) => handleFieldChange("url_logo", e.target.value)}
                placeholder="https://... hoặc /images/..."
              />
              <p className="settings-helper">
                Để trống để dùng logo chữ. Ảnh tải lên sẽ được ưu tiên nếu bạn chọn tệp.
              </p>
            </div>

            <div className="settings-upload-box">
              <label htmlFor="setting-logo-file">Tải logo lên</label>
              <div className="settings-file-input-wrap">
                <input
                  ref={fileInputRef}
                  id="setting-logo-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                />
              </div>
              <p className="settings-helper">JPG, PNG hoặc WEBP · Tối đa 5 MB</p>

              {effectiveLogoPreview && (
                <div className="settings-logo-preview-row">
                  <div className="settings-logo-preview-left">
                    <img
                      src={effectiveLogoPreview}
                      alt="Xem trước logo cửa hàng"
                      className="settings-logo-preview-img"
                    />
                    <div className="settings-logo-preview-meta">
                      <strong>
                        {selectedLogoFile ? `Tệp mới: ${selectedLogoFile.name}` : "Logo hiện tại"}
                      </strong>
                      <span>
                        {selectedLogoFile
                          ? "Bấm 'Lưu cài đặt' để áp dụng logo này lên cửa hàng."
                          : "Đang hiển thị trên Header và Footer của cửa hàng."}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="settings-clear-logo-btn"
                    onClick={handleClearLogo}
                  >
                    Dùng logo chữ
                  </button>
                </div>
              )}
            </div>

            <div className="settings-grid-2">
              <div className="settings-field">
                <label htmlFor="setting-email">Email liên hệ</label>
                <input
                  id="setting-email"
                  type="email"
                  value={form.email_lien_he}
                  onChange={(e) => handleFieldChange("email_lien_he", e.target.value)}
                  placeholder="support@eva-fashion.vn"
                />
              </div>

              <div className="settings-field">
                <label htmlFor="setting-phone">Số điện thoại</label>
                <input
                  id="setting-phone"
                  type="text"
                  value={form.so_dien_thoai}
                  onChange={(e) => handleFieldChange("so_dien_thoai", e.target.value)}
                  placeholder="1900 0000"
                />
              </div>
            </div>

            <div className="settings-field">
              <label htmlFor="setting-address">Địa chỉ</label>
              <input
                id="setting-address"
                type="text"
                value={form.dia_chi}
                onChange={(e) => handleFieldChange("dia_chi", e.target.value)}
                placeholder="Nhập địa chỉ cửa hàng (tùy chọn)"
              />
            </div>

            <div className="settings-field">
              <label htmlFor="setting-header-notice">Thông báo Header</label>
              <input
                id="setting-header-notice"
                type="text"
                value={form.thong_bao_header}
                onChange={(e) => handleFieldChange("thong_bao_header", e.target.value)}
                placeholder="Miễn phí vận chuyển cho đơn hàng từ 500.000đ"
              />
              <p className="settings-helper">Nội dung này hiển thị trên đầu trang cửa hàng.</p>
            </div>

            <div className="settings-field">
              <label htmlFor="setting-copyright">Copyright Footer</label>
              <input
                id="setting-copyright"
                type="text"
                value={form.copyright_footer}
                onChange={(e) => handleFieldChange("copyright_footer", e.target.value)}
                placeholder="© 2026 EVA. Bảo lưu mọi quyền."
              />
            </div>

            <div className="settings-actions">
              <button type="submit" className="settings-save-btn" disabled={saving}>
                {saving ? "Đang lưu..." : "Lưu cài đặt"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default AdminSettings;

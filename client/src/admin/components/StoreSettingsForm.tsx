import { useState, type FormEvent } from "react";
import type { StoreSettings } from "../../types/storeSettings";
import { storefrontUrl } from "../../utils/storefrontUrl";
import ContentImageField from "./ContentImageField";

interface StoreSettingsFormProps {
  settings: StoreSettings;
  busy: boolean;
  onSave: (data: FormData) => void;
}

export default function StoreSettingsForm({ settings, busy, onSave }: StoreSettingsFormProps) {
  const [logoUrl, setLogoUrl] = useState(settings.logo_url);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(new FormData(event.currentTarget));
  };

  return (
    <form className="admin-editor-form admin-settings-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>Tên thương hiệu<input name="brand_name" maxLength={80} defaultValue={settings.brand_name} required /></label>
        <label>Tagline<input name="tagline" maxLength={120} defaultValue={settings.tagline} /></label>
        <label className="admin-editor-wide">Mô tả cửa hàng<textarea name="description" rows={3} maxLength={500} defaultValue={settings.description} /></label>
        <label className="admin-editor-wide">URL logo
          <input name="logo_url" maxLength={2048} value={logoUrl} onChange={(event) => setLogoUrl(event.target.value)} placeholder="https://… hoặc /images/…" />
          <small>Để trống để dùng logo chữ. Ảnh tải lên sẽ được ưu tiên nếu bạn chọn tệp.</small>
        </label>
        <ContentImageField name="logo_image" label="Tải logo lên" source={storefrontUrl(logoUrl) ?? undefined} />
        <label>Email liên hệ<input name="contact_email" type="email" maxLength={254} defaultValue={settings.contact_email} /></label>
        <label>Số điện thoại<input name="contact_phone" type="tel" maxLength={40} defaultValue={settings.contact_phone} /></label>
        <label className="admin-editor-wide">Địa chỉ<input name="address" maxLength={255} defaultValue={settings.address} /></label>
        <label className="admin-editor-wide">Thông báo Header
          <input name="header_announcement" maxLength={200} defaultValue={settings.header_announcement} />
          <small>Thông báo miễn phí vận chuyển dùng ngưỡng của chính sách cửa hàng.</small>
        </label>
        <label className="admin-editor-wide">Copyright Footer<input name="footer_copyright" maxLength={200} defaultValue={settings.footer_copyright} /></label>
      </fieldset>
      <div className="admin-editor-actions">
        <button type="submit" className="admin-primary-button" disabled={busy}>{busy ? "Đang lưu…" : "Lưu cài đặt"}</button>
      </div>
    </form>
  );
}

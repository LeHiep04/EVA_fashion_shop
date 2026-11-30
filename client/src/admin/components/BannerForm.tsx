import type { FormEvent } from "react";
import { MAX_BANNER_ORDER, type AdminBanner } from "../../types/banner";
import ContentImageField from "./ContentImageField";

interface BannerFormProps {
  banner: AdminBanner | null;
  nextOrder: number;
  busy: boolean;
  onSave: (data: FormData) => void;
  onCancel: () => void;
}

export default function BannerForm({ banner, nextOrder, busy, onSave, onCancel }: BannerFormProps) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(new FormData(event.currentTarget));
  };

  return (
    <form className="admin-editor-form" onSubmit={submit}>
      <h2>{banner ? "Sửa banner" : "Thêm banner"}</h2>
      <fieldset disabled={busy}>
        <label>Tiêu đề<input name="title" maxLength={180} defaultValue={banner?.title} required /></label>
        <label>Eyebrow<input name="eyebrow" maxLength={120} defaultValue={banner?.eyebrow} /></label>
        <label className="admin-editor-wide">Mô tả<textarea name="description" maxLength={500} rows={3} defaultValue={banner?.description} /></label>
        <label>Chữ nút CTA<input name="button" maxLength={80} defaultValue={banner?.button} /></label>
        <label>URL đích<input name="link" maxLength={2048} placeholder="/products hoặc https://…" defaultValue={banner?.link} /></label>
        <label>Thứ tự<input name="thu_tu" type="number" min={1} max={MAX_BANNER_ORDER} step={1} defaultValue={banner?.thu_tu ?? nextOrder} required /></label>
        <label>Trạng thái
          <select name="trang_thai" defaultValue={banner?.trang_thai ?? "VISIBLE"}>
            <option value="VISIBLE">Hiện</option>
            <option value="HIDDEN">Ẩn</option>
          </select>
        </label>
        <ContentImageField name="image" label="Ảnh desktop" source={banner?.image_url} required={!banner} />
        {banner && <small className="admin-editor-wide">Để trống tệp nếu muốn giữ ảnh hiện tại.</small>}
      </fieldset>
      <div className="admin-editor-actions">
        <button type="button" className="admin-editor-button" disabled={busy} onClick={onCancel}>Hủy</button>
        <button type="submit" className="admin-primary-button" disabled={busy}>{busy ? "Đang lưu…" : "Lưu banner"}</button>
      </div>
    </form>
  );
}

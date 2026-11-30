import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { MAX_CLOTHING_RACK_ORDER, type ClothingRackItem } from "../../types/clothingRack";
import type { Product } from "../../types/product";

interface ClothingRackFormProps {
  item: ClothingRackItem | null;
  products: Product[];
  nextOrder: number;
  busy: boolean;
  onSave: (data: FormData) => void;
  onCancel: () => void;
}

const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxImageSize = 5 * 1024 * 1024;

function ImageField({ name, label, image }: { name: string; label: string; image?: string }) {
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const chooseImage = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    let error = "";

    if (file && !imageTypes.includes(file.type)) error = "Chỉ hỗ trợ ảnh JPG, PNG hoặc WEBP.";
    else if (file && file.size > maxImageSize) error = "Ảnh không được vượt quá 5 MB.";

    input.setCustomValidity(error);
    setPreview(file && !error ? URL.createObjectURL(file) : null);
    if (error) input.reportValidity();
  };

  const source = preview ?? image;

  return (
    <label className="admin-rack-image-field">
      <span>{label}</span>
      {source && <img src={source} alt={`Xem trước ${label.toLowerCase()}`} />}
      <input name={name} type="file" accept={imageTypes.join(",")} onChange={chooseImage} required={!image} />
      <small>{image ? "Để trống để giữ ảnh hiện tại." : "JPG, PNG hoặc WEBP · Tối đa 5 MB"}</small>
    </label>
  );
}

export default function ClothingRackForm({ item, products, nextOrder, busy, onSave, onCancel }: ClothingRackFormProps) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(new FormData(event.currentTarget));
  };

  return (
    <form className="admin-rack-form" onSubmit={submit}>
      <h2>{item ? "Sửa trang phục" : "Thêm trang phục"}</h2>
      <fieldset disabled={busy}>
        <label>
          <span>Sản phẩm</span>
          <select name="ma_sp" defaultValue={item?.ma_sp ?? ""} required>
            <option value="" disabled>Chọn sản phẩm theo mã</option>
            {products.map((product) => (
              <option key={product.ma_sp} value={product.ma_sp}>
                #{product.ma_sp} · {product.ten_sp}
                {product.trang_thai === "HIDDEN" && " (Đã ẩn)"}
                {product.trang_thai === "OUT_OF_STOCK" && " (Hết hàng)"}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Tên hiển thị</span>
          <input name="ten_hien_thi" defaultValue={item?.ten_hien_thi} maxLength={180} required />
        </label>

        <label>
          <span>Nhãn mô tả</span>
          <input name="nhan_mo_ta" defaultValue={item?.nhan_mo_ta} maxLength={120} />
        </label>

        <div className="admin-rack-form-order">
          <label>
            <span>Trạng thái</span>
            <select name="trang_thai" defaultValue={item?.trang_thai ?? "VISIBLE"}>
              <option value="VISIBLE">Hiện</option>
              <option value="HIDDEN">Ẩn</option>
            </select>
          </label>
          <label>
            <span>Thứ tự</span>
            <input name="thu_tu" type="number" min={1} max={MAX_CLOTHING_RACK_ORDER} step={1} defaultValue={item?.thu_tu ?? nextOrder} required />
          </label>
        </div>

        <ImageField name="front_image" label="Ảnh mặt trước" image={item?.front_image_url} />
        <ImageField name="side_image" label="Ảnh mặt nghiêng" image={item?.side_image_url} />
      </fieldset>

      <div className="admin-rack-form-actions">
        <button type="button" className="admin-rack-button" disabled={busy} onClick={onCancel}>Hủy</button>
        <button type="submit" className="admin-primary-button" disabled={busy}>{busy ? "Đang lưu…" : "Lưu trang phục"}</button>
      </div>
    </form>
  );
}

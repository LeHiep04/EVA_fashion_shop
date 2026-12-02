import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Category } from "../../types/category";
import type { Voucher, VoucherFormData } from "../../services/voucherService";

function localDateTime(value: Date) {
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 19);
}

function initialForm(voucher: Voucher | null): VoucherFormData {
  if (voucher) {
    return {
      ma_code: voucher.ma_code,
      ten_voucher: voucher.ten_voucher,
      loai_giam: voucher.loai_giam,
      gia_tri_giam: Number(voucher.gia_tri_giam),
      don_toi_thieu: Number(voucher.don_toi_thieu),
      giam_toi_da: voucher.giam_toi_da == null ? null : Number(voucher.giam_toi_da),
      so_luong: voucher.so_luong,
      ngay_bat_dau: localDateTime(new Date(voucher.ngay_bat_dau)),
      ngay_ket_thuc: localDateTime(new Date(voucher.ngay_ket_thuc)),
      is_flash_sale: voucher.is_flash_sale,
      trang_thai: voucher.trang_thai,
      pham_vi_ap_dung: voucher.pham_vi_ap_dung,
      ma_dm_ap_dung: voucher.ma_dm_ap_dung,
    };
  }

  const now = new Date();
  const end = new Date(now);
  end.setDate(end.getDate() + 3);
  return {
    ma_code: "",
    ten_voucher: "",
    loai_giam: "PERCENT",
    gia_tri_giam: 10,
    don_toi_thieu: 0,
    giam_toi_da: null,
    so_luong: 100,
    ngay_bat_dau: localDateTime(now),
    ngay_ket_thuc: localDateTime(end),
    is_flash_sale: 0,
    trang_thai: 1,
    pham_vi_ap_dung: "ALL",
    ma_dm_ap_dung: null,
  };
}

interface SaleFormModalProps {
  voucher: Voucher | null;
  categories: Category[];
  busy: boolean;
  error: string;
  onSave: (form: VoucherFormData) => void;
  onClose: () => void;
}

export default function SaleFormModal({ voucher, categories, busy, error, onSave, onClose }: SaleFormModalProps) {
  const [form, setForm] = useState(() => initialForm(voucher));
  const [formError, setFormError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const flashSale = form.is_flash_sale === 1;
  const showCap = !flashSale || form.loai_giam === "PERCENT";
  const typeLocked = voucher != null && (voucher.da_su_dung > 0 || Boolean(voucher.has_orders));

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const patch = <K extends keyof VoucherFormData>(key: K, value: VoucherFormData[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const start = new Date(form.ngay_bat_dau);
    const end = new Date(form.ngay_ket_thuc);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      setFormError("Thời gian kết thúc phải sau thời gian bắt đầu.");
      return;
    }
    setFormError("");
    onSave({
      ...form,
      don_toi_thieu: flashSale ? 0 : form.don_toi_thieu,
      giam_toi_da: showCap ? form.giam_toi_da : null,
      ma_dm_ap_dung: form.pham_vi_ap_dung === "CATEGORY" ? form.ma_dm_ap_dung : null,
      ngay_bat_dau: start.toISOString(),
      ngay_ket_thuc: end.toISOString(),
    });
  };
  const selectedCategoryUnavailable = form.ma_dm_ap_dung != null &&
    !categories.some((category) => category.ma_dm === form.ma_dm_ap_dung);

  return (
    <dialog ref={dialog} className="admin-sale-dialog" aria-labelledby="sale-form-title" onCancel={(event) => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
      <form onSubmit={submit}>
        <h2 id="sale-form-title">{voucher ? "Chỉnh sửa chương trình" : "Thêm chương trình"}</h2>
        <fieldset className="admin-sale-fields" disabled={busy}>
          <label>
            Loại chương trình
            <select disabled={typeLocked} value={form.is_flash_sale}
              onChange={(event) => patch("is_flash_sale", event.target.value === "1" ? 1 : 0)}>
              <option value="0">Voucher</option><option value="1">Flash Sale</option>
            </select>
            {typeLocked && <small>Chương trình đã phát sinh lượt dùng hoặc lịch sử đơn hàng.</small>}
          </label>
          <label>
            Mã chương trình
            <input required maxLength={50} value={form.ma_code} onChange={(event) => patch("ma_code", event.target.value)} />
          </label>
          <label className="admin-sale-wide">
            Tên chương trình
            <input required maxLength={150} value={form.ten_voucher} onChange={(event) => patch("ten_voucher", event.target.value)} />
          </label>
          <label>
            Loại giảm giá
            <select value={form.loai_giam} onChange={(event) => patch("loai_giam", event.target.value as VoucherFormData["loai_giam"])}>
              <option value="PERCENT">Phần trăm</option><option value="FIXED">Số tiền cố định</option>
            </select>
          </label>
          <label>
            Giá trị giảm ({form.loai_giam === "PERCENT" ? "%" : "đ"})
            <input type="number" required step="0.01" min="0.01"
              max={form.loai_giam === "PERCENT" ? 100 : 9999999999999.99}
              value={form.gia_tri_giam || ""} onChange={(event) => patch("gia_tri_giam", Number(event.target.value))} />
          </label>
          {!flashSale && (
            <label>
              Đơn tối thiểu (đ)
              <input type="number" required min="0" step="0.01" max="9999999999999.99"
                value={form.don_toi_thieu} onChange={(event) => patch("don_toi_thieu", Number(event.target.value))} />
            </label>
          )}
          {showCap && (
            <label>
              Mức giảm tối đa (đ)
              <input type="number" min="0.01" step="0.01" max="9999999999999.99" placeholder="Không giới hạn"
                value={form.giam_toi_da ?? ""} onChange={(event) => patch("giam_toi_da", event.target.value ? Number(event.target.value) : null)} />
            </label>
          )}
          <label>
            Số lượt cấu hình
            <input type="number" required min={Math.max(1, voucher?.da_su_dung ?? 0)} max="4294967295" step="1"
              value={form.so_luong || ""} onChange={(event) => patch("so_luong", Number(event.target.value))} />
            <small>{flashSale ? "Mỗi sản phẩm hưởng Flash Sale dùng một lượt." : "Mỗi đơn sử dụng mã dùng một lượt."}</small>
          </label>
          <label>
            Phạm vi áp dụng
            <select value={form.pham_vi_ap_dung}
              onChange={(event) => patch("pham_vi_ap_dung", event.target.value as VoucherFormData["pham_vi_ap_dung"])}>
              <option value="ALL">Toàn cửa hàng</option><option value="CATEGORY">Theo danh mục</option>
            </select>
          </label>
          {form.pham_vi_ap_dung === "CATEGORY" && (
            <label>
              Danh mục
              <select required value={form.ma_dm_ap_dung ?? ""}
                onChange={(event) => patch("ma_dm_ap_dung", event.target.value ? Number(event.target.value) : null)}>
                <option value="">Chọn danh mục</option>
                {selectedCategoryUnavailable && <option value={form.ma_dm_ap_dung ?? ""} disabled>{voucher?.ten_dm} (đã ẩn)</option>}
                {categories.map((category) => <option key={category.ma_dm} value={category.ma_dm}>{category.ten_dm}</option>)}
              </select>
            </label>
          )}
          <label>
            Bắt đầu
            <input type="datetime-local" required step="1" value={form.ngay_bat_dau}
              onChange={(event) => patch("ngay_bat_dau", event.target.value)} />
          </label>
          <label>
            Kết thúc
            <input type="datetime-local" required step="1" value={form.ngay_ket_thuc}
              onChange={(event) => patch("ngay_ket_thuc", event.target.value)} />
          </label>
          <label className="admin-sale-checkbox">
            <input type="checkbox" checked={form.trang_thai === 1} onChange={(event) => patch("trang_thai", event.target.checked ? 1 : 0)} />
            Bật chương trình
          </label>
        </fieldset>
        {(formError || error) && <p className="admin-sale-error" role="alert">{formError || error}</p>}
        <div className="admin-sale-dialog-actions">
          <button type="button" className="admin-secondary-button" onClick={onClose} disabled={busy}>Hủy</button>
          <button type="submit" className="admin-primary-button" disabled={busy}>{busy ? "Đang lưu…" : "Lưu chương trình"}</button>
        </div>
      </form>
    </dialog>
  );
}

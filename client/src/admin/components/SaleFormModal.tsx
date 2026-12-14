/**
 * [File]: SaleFormModal.tsx
 * [Khu vực]: Admin Modal
 * [Mô tả]: Modal tạo/sửa Voucher & Flash Sale (phạm vi ALL/CATEGORY, giới hạn giảm tối đa)
 * [Hàm / Thành phần chính]: SaleFormModal, scope
 */
import { AlertCircle, X } from "lucide-react";
import type { CreateVoucherData } from "../../services/voucherService";
import type { Category } from "../../types/category";

interface SaleFormModalProps {
  isOpen: boolean;
  editingId: number | null;
  form: CreateVoucherData;
  categories: Category[];
  error: string;
  saving: boolean;
  onChangeForm: (next: CreateVoucherData) => void;
  onClose: () => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

export default function SaleFormModal({
  isOpen,
  editingId,
  form,
  categories,
  error,
  saving,
  onChangeForm,
  onClose,
  onSubmit,
}: SaleFormModalProps) {
  if (!isOpen) return null;

  return (
    <div className="sales-modal-overlay">
      <div className="sales-modal">
        <div className="sales-modal-header">
          <h2>
            {editingId
              ? "Chỉnh sửa chương trình Sale / Voucher"
              : "Tạo chương trình Sale / Mã giảm giá mới"}
          </h2>
          <button type="button" className="sales-modal-close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {error && (
          <div
            style={{
              margin: "16px 24px 0",
              padding: "10px 14px",
              background: "#fef2f2",
              border: "1px solid #fee2e2",
              borderRadius: "8px",
              color: "#b91c1c",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "13px",
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={onSubmit} className="sales-form">
          <div className="sales-form-row">
            <div className="sales-form-group">
              <label>Mã Voucher (Code) *</label>
              <input
                type="text"
                required
                placeholder="VD: FLASH30, EVA2026"
                value={form.ma_code}
                onChange={(e) =>
                  onChangeForm({ ...form, ma_code: e.target.value.toUpperCase() })
                }
              />
            </div>

            <div className="sales-form-group">
              <label>Loại giảm giá *</label>
              <select
                value={form.loai_giam}
                onChange={(e) =>
                  onChangeForm({
                    ...form,
                    loai_giam: e.target.value as "PERCENT" | "FIXED",
                  })
                }
              >
                <option value="PERCENT">Giảm theo Phần trăm (%)</option>
                <option value="FIXED">Giảm theo Số tiền (VNĐ)</option>
              </select>
            </div>
          </div>

          <div className="sales-form-group">
            <label>Tên chương trình Sale *</label>
            <input
              type="text"
              required
              placeholder="VD: Siêu Sale Tháng 11 - Giảm 30% Tất Cả Sản Phẩm"
              value={form.ten_voucher}
              onChange={(e) =>
                onChangeForm({ ...form, ten_voucher: e.target.value })
              }
            />
          </div>

          <div className="sales-form-row">
            <div className="sales-form-group">
              <label>Phạm vi áp dụng sản phẩm *</label>
              <select
                value={form.pham_vi_ap_dung || "ALL"}
                onChange={(e) => {
                  const scope = e.target.value as "ALL" | "CATEGORY";
                  onChangeForm({
                    ...form,
                    pham_vi_ap_dung: scope,
                    ma_dm_ap_dung:
                      scope === "ALL"
                        ? null
                        : form.ma_dm_ap_dung || (categories[0]?.ma_dm ?? null),
                  });
                }}
              >
                <option value="ALL">Áp dụng cho Tất cả sản phẩm</option>
                <option value="CATEGORY">
                  Chỉ áp dụng cho 1 Danh mục cụ thể (VD: Quần, Áo...)
                </option>
              </select>
            </div>

            {form.pham_vi_ap_dung === "CATEGORY" && (
              <div className="sales-form-group">
                <label>Chọn danh mục áp dụng *</label>
                <select
                  value={form.ma_dm_ap_dung || ""}
                  onChange={(e) =>
                    onChangeForm({
                      ...form,
                      ma_dm_ap_dung: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  required
                >
                  <option value="">-- Chọn danh mục được giảm giá --</option>
                  {categories.map((cat) => (
                    <option key={cat.ma_dm} value={cat.ma_dm}>
                      {cat.ten_dm}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="sales-form-row">
            <div className="sales-form-group">
              <label>
                {form.loai_giam === "PERCENT"
                  ? "Mức giảm (%) *"
                  : "Số tiền giảm (VNĐ) *"}
              </label>
              <input
                type="number"
                required
                min={1}
                max={form.loai_giam === "PERCENT" ? 100 : 10000000}
                placeholder={form.loai_giam === "PERCENT" ? "30" : "50000"}
                value={form.gia_tri_giam}
                onChange={(e) =>
                  onChangeForm({ ...form, gia_tri_giam: Number(e.target.value) })
                }
              />
            </div>

            <div className="sales-form-group">
              <label>Giảm tối đa (VNĐ)</label>
              <input
                type="number"
                min={0}
                placeholder="VD: 500000 (Để trống nếu không giới hạn)"
                value={form.giam_toi_da || ""}
                onChange={(e) =>
                  onChangeForm({
                    ...form,
                    giam_toi_da: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </div>
          </div>

          <div className="sales-form-row">
            <div className="sales-form-group">
              <label>Đơn tối thiểu áp dụng (VNĐ)</label>
              <input
                type="number"
                min={0}
                placeholder="VD: 500000"
                value={form.don_toi_thieu}
                onChange={(e) =>
                  onChangeForm({ ...form, don_toi_thieu: Number(e.target.value) })
                }
              />
            </div>

            <div className="sales-form-group">
              <label>Số lượng mã phát hành</label>
              <input
                type="number"
                min={1}
                value={form.so_luong}
                onChange={(e) =>
                  onChangeForm({ ...form, so_luong: Number(e.target.value) })
                }
              />
            </div>
          </div>

          <div className="sales-form-row">
            <div className="sales-form-group">
              <label>Ngày & Giờ bắt đầu Sale *</label>
              <input
                type="datetime-local"
                required
                value={form.ngay_bat_dau}
                onChange={(e) =>
                  onChangeForm({ ...form, ngay_bat_dau: e.target.value })
                }
              />
            </div>

            <div className="sales-form-group">
              <label>Ngày & Giờ kết thúc Sale *</label>
              <input
                type="datetime-local"
                required
                value={form.ngay_ket_thuc}
                onChange={(e) =>
                  onChangeForm({ ...form, ngay_ket_thuc: e.target.value })
                }
              />
            </div>
          </div>

          <label className="sales-checkbox-card">
            <input
              type="checkbox"
              checked={Boolean(form.is_flash_sale)}
              onChange={(e) =>
                onChangeForm({ ...form, is_flash_sale: e.target.checked ? 1 : 0 })
              }
            />
            <div>
              <span>🔥 Bật hiển thị Flash Sale với đồng hồ đếm ngược trên trang chủ</span>
              <p style={{ margin: "3px 0 0", fontSize: "12px", color: "#6b7280" }}>
                Khách hàng truy cập trang chủ sẽ thấy Banner đếm ngược thời gian và nút lấy mã ngay lập tức.
              </p>
            </div>
          </label>

          <div className="sales-modal-footer">
            <button type="button" className="sales-cancel-btn" onClick={onClose}>
              Hủy
            </button>
            <button type="submit" className="sales-submit-btn" disabled={saving}>
              {saving ? "Đang lưu..." : editingId ? "Lưu thay đổi" : "Tạo chương trình"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

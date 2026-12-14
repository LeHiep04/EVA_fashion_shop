/**
 * [File]: SizeGuideSection.tsx
 * [Khu vực]: Admin Product Form
 * [Mô tả]: Phần nhập/tự điền nhanh Bảng size tư vấn (quần áo, nón, dép) cho Chatbot AI
 * [Hàm / Thành phần chính]: isAccessorySizeName, normalized, SizeGuideSection, accessorySize, notePlaceholder, selected
 */
import { Plus, Sparkles, Trash2 } from "lucide-react";
import type {
  AdminProductSizeGuide,
  ProductOptions,
} from "../../../services/productService";

interface SizeGuideSectionProps {
  options: ProductOptions;
  sizeGuides: AdminProductSizeGuide[];
  onAddSizeGuide: () => void;
  onAutoFillSizeGuides: () => void;
  onUpdateSizeGuide: (
    index: number,
    field: keyof AdminProductSizeGuide,
    value: string | number | null
  ) => void;
  onRemoveSizeGuide: (index: number) => void;
}

function isAccessorySizeName(sizeName?: string) {
  const normalized = String(sizeName || "").trim().toUpperCase();
  return /^(3[4-9]|4[0-5]|FREESIZE|\d{2}-\d{2}CM)$/.test(normalized);
}

export default function SizeGuideSection({
  options,
  sizeGuides,
  onAddSizeGuide,
  onAutoFillSizeGuides,
  onUpdateSizeGuide,
  onRemoveSizeGuide,
}: SizeGuideSectionProps) {
  return (
    <section className="product-form-section">
      <div className="product-variant-heading">
        <div>
          <h3>Bảng size tư vấn</h3>
          <p className="product-form-hint">
            Nhập thông số cơ thể tương ứng với từng size để chatbot có thể tư vấn
            kích thước phù hợp cho khách hàng.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="product-add-variant"
            onClick={onAutoFillSizeGuides}
            title="Tự điền thông số chuẩn theo các size đã chọn ở trên"
          >
            <Sparkles size={15} />
            Tự điền size chuẩn
          </button>

          <button
            type="button"
            className="product-add-variant"
            onClick={onAddSizeGuide}
          >
            <Plus size={16} />
            Thêm size
          </button>
        </div>
      </div>

      {sizeGuides.length === 0 ? (
        <p className="product-form-hint">
          Chưa có dữ liệu tư vấn size. Bạn có thể thêm bảng size nếu muốn chatbot
          tư vấn kích thước cho sản phẩm này.
        </p>
      ) : (
        <div className="product-size-guide-list">
          {sizeGuides.map((item, index) => {
            const accessorySize = isAccessorySizeName(item.ten_size);
            const notePlaceholder = accessorySize
              ? /^(3[4-9]|4[0-5])$/.test(String(item.ten_size || "").trim())
                ? "Ví dụ: Dài bàn chân 23.0 - 23.5 cm"
                : "Ví dụ: Vòng đầu 56 - 58 cm"
              : "Ví dụ: Form rộng";

            return (
            <div className="product-size-guide-row" key={index}>
              <div className="product-variant-number">{index + 1}</div>

              <label className="product-form-field">
                <span>Kích thước *</span>
                <select
                  value={item.ma_size || ""}
                  onChange={(event) => {
                    const selected = options.sizes.find(
                      (size) => Number(size.ma_size) === Number(event.target.value)
                    );

                    onUpdateSizeGuide(
                      index,
                      "ma_size",
                      selected ? Number(selected.ma_size) : 0
                    );
                    onUpdateSizeGuide(index, "ten_size", selected?.ten_size || "");
                  }}
                  required
                >
                  <option value="">Chọn size</option>
                  {options.sizes.map((size) => (
                    <option
                      key={size.ma_size}
                      value={size.ma_size}
                      disabled={sizeGuides.some(
                        (guide, guideIndex) =>
                          guideIndex !== index &&
                          Number(guide.ma_size) === Number(size.ma_size)
                      )}
                    >
                      {size.ten_size}
                    </option>
                  ))}
                </select>
              </label>

              {!accessorySize && (
                <>
                  <label className="product-form-field">
                    <span>Chiều cao từ (cm)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={item.chieu_cao_min ?? ""}
                      onChange={(event) =>
                        onUpdateSizeGuide(
                          index,
                          "chieu_cao_min",
                          event.target.value === "" ? null : event.target.value
                        )
                      }
                      placeholder="Ví dụ: 150"
                    />
                  </label>

                  <label className="product-form-field">
                    <span>Chiều cao đến (cm)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={item.chieu_cao_max ?? ""}
                      onChange={(event) =>
                        onUpdateSizeGuide(
                          index,
                          "chieu_cao_max",
                          event.target.value === "" ? null : event.target.value
                        )
                      }
                      placeholder="Ví dụ: 160"
                    />
                  </label>

                  <label className="product-form-field">
                    <span>Cân nặng từ (kg)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={item.can_nang_min ?? ""}
                      onChange={(event) =>
                        onUpdateSizeGuide(
                          index,
                          "can_nang_min",
                          event.target.value === "" ? null : event.target.value
                        )
                      }
                      placeholder="Ví dụ: 40"
                    />
                  </label>

                  <label className="product-form-field">
                    <span>Cân nặng đến (kg)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={item.can_nang_max ?? ""}
                      onChange={(event) =>
                        onUpdateSizeGuide(
                          index,
                          "can_nang_max",
                          event.target.value === "" ? null : event.target.value
                        )
                      }
                      placeholder="Ví dụ: 50"
                    />
                  </label>

                  <label className="product-form-field">
                    <span>Vòng ngực (cm)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={item.vong_nguc ?? ""}
                      onChange={(event) =>
                        onUpdateSizeGuide(
                          index,
                          "vong_nguc",
                          event.target.value === "" ? null : event.target.value
                        )
                      }
                      placeholder="Không bắt buộc"
                    />
                  </label>

                  <label className="product-form-field">
                    <span>Vòng eo (cm)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={item.vong_eo ?? ""}
                      onChange={(event) =>
                        onUpdateSizeGuide(
                          index,
                          "vong_eo",
                          event.target.value === "" ? null : event.target.value
                        )
                      }
                      placeholder="Không bắt buộc"
                    />
                  </label>
                </>
              )}

              <label className="product-form-field">
                <span>{accessorySize ? "Thông số / Ghi chú (cm)" : "Ghi chú"}</span>
                <input
                  value={item.ghi_chu ?? ""}
                  onChange={(event) =>
                    onUpdateSizeGuide(index, "ghi_chu", event.target.value || null)
                  }
                  placeholder={notePlaceholder}
                />
              </label>

              <button
                type="button"
                className="product-remove-variant"
                onClick={() => onRemoveSizeGuide(index)}
                title="Xóa size tư vấn"
              >
                <Trash2 size={17} />
              </button>
            </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

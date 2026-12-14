/**
 * [File]: VariantMatrixSection.tsx
 * [Khu vực]: Admin Product Form
 * [Mô tả]: Phần chọn nhiều Màu × nhiều Size để tự động sinh biến thể và mã SKU
 * [Hàm / Thành phần chính]: VariantMatrixSection, validVariants, totalStock, colorId, isSelected, sizeId, val
 */
import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2, CheckCircle2 } from "lucide-react";
import type { ProductOptions } from "../../../services/productService";
import type { ProductVariant } from "./types";

interface VariantMatrixSectionProps {
  options: ProductOptions;
  variants: ProductVariant[];
  selectedColorsForGen: number[];
  selectedSizesForGen: number[];
  genDefaultStock: number;
  onToggleColorForGen: (colorId: number) => void;
  onToggleSizeForGen: (sizeId: number) => void;
  onChangeGenDefaultStock: (stock: number) => void;
  onAddVariant: () => void;
  onUpdateVariant: (
    index: number,
    field: keyof ProductVariant,
    value: string | number
  ) => void;
  onRemoveVariant: (index: number) => void;
}

export default function VariantMatrixSection({
  options,
  variants,
  selectedColorsForGen,
  selectedSizesForGen,
  genDefaultStock,
  onToggleColorForGen,
  onToggleSizeForGen,
  onChangeGenDefaultStock,
  onAddVariant,
  onUpdateVariant,
  onRemoveVariant,
}: VariantMatrixSectionProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const validVariants = variants.filter((v) => v.ma_mau && v.ma_size);
  const totalStock = validVariants.reduce(
    (sum, v) => sum + Number(v.so_luong_ton || 0),
    0
  );

  return (
    <section className="product-form-section">
      <div className="product-variant-heading">
        <div>
          <h3>Màu sắc, kích thước & tồn kho</h3>
          <p className="product-form-hint">
            Chỉ cần bấm chọn màu, chọn size và nhập tồn kho — hệ thống tự động tạo biến thể & mã SKU khi lưu.
          </p>
        </div>
      </div>

      <div className="variant-matrix-generator">
        <div style={{ marginBottom: "14px" }}>
          <strong className="variant-quick-label">
            1. Chọn màu sắc *
          </strong>
          <div className="variant-matrix-chips">
            {options.colors.map((c) => {
              const colorId = Number(c.ma_mau);
              const isSelected = selectedColorsForGen.includes(colorId);
              return (
                <button
                  type="button"
                  key={c.ma_mau}
                  className={`variant-chip ${isSelected ? "active" : ""}`}
                  onClick={() => onToggleColorForGen(colorId)}
                >
                  <span
                    className="variant-chip-color-dot"
                    style={{ background: c.ma_hex || "#888" }}
                  />
                  {c.ten_mau}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginBottom: "16px" }}>
          <strong className="variant-quick-label">
            2. Chọn kích thước (Size) *
          </strong>
          <div className="variant-matrix-chips">
            {options.sizes.map((s) => {
              const sizeId = Number(s.ma_size);
              const isSelected = selectedSizesForGen.includes(sizeId);
              return (
                <button
                  type="button"
                  key={s.ma_size}
                  className={`variant-chip ${isSelected ? "active" : ""}`}
                  onClick={() => onToggleSizeForGen(sizeId)}
                >
                  {s.ten_size}
                </button>
              );
            })}
          </div>
        </div>

        <div className="variant-matrix-actions">
          <div className="variant-quick-stock">
            <strong className="variant-quick-label" style={{ marginBottom: 0 }}>
              3. Tồn kho mỗi loại:
            </strong>
            <input
              type="text"
              inputMode="numeric"
              value={genDefaultStock === 0 ? "" : genDefaultStock}
              placeholder="0"
              onChange={(e) => {
                const val = e.target.value.replace(/\D/g, "");
                onChangeGenDefaultStock(val ? Number(val) : 0);
              }}
              className="variant-stock-input"
            />
          </div>

          {validVariants.length > 0 ? (
            <div className="variant-ready-badge">
              <CheckCircle2 size={16} />
              <span>
                Đã tự động tạo{" "}
                <strong>
                  {validVariants.length} phân loại
                </strong>{" "}
                ({selectedColorsForGen.length} màu × {selectedSizesForGen.length}{" "}
                size · Tổng kho: <strong>{totalStock}</strong>)
              </span>
            </div>
          ) : (
            <span className="variant-pending-hint">
              Chọn ít nhất 1 màu và 1 size ở trên để lưu sản phẩm.
            </span>
          )}
        </div>
      </div>

      {/* Thu gọn phần tùy chỉnh chi tiết từng biến thể */}
      <div className="variant-advanced-bar">
        <button
          type="button"
          className="variant-advanced-toggle"
          onClick={() => setShowAdvanced((prev) => !prev)}
        >
          {showAdvanced ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          <span>
            {showAdvanced
              ? "Ẩn danh sách tùy chỉnh chi tiết"
              : `Tùy chỉnh riêng từng màu/size — SKU, giá riêng, tồn kho (${validVariants.length})`}
          </span>
        </button>

        {showAdvanced && (
          <button
            type="button"
            className="product-add-variant"
            onClick={onAddVariant}
          >
            <Plus size={15} />
            Thêm dòng thủ công
          </button>
        )}
      </div>

      {showAdvanced && (
        <div className="product-variant-list">
          {variants.map((variant, index) => (
            <div className="product-variant-row" key={index}>
              <div className="product-variant-number">{index + 1}</div>

              <label className="product-form-field">
                <span>Màu sắc *</span>
                <select
                  value={variant.ma_mau}
                  onChange={(event) =>
                    onUpdateVariant(index, "ma_mau", event.target.value)
                  }
                >
                  <option value="">Chọn màu</option>
                  {options.colors.map((item) => (
                    <option key={item.ma_mau} value={item.ma_mau}>
                      {item.ten_mau}
                    </option>
                  ))}
                </select>
              </label>

              <label className="product-form-field">
                <span>Kích thước *</span>
                <select
                  value={variant.ma_size}
                  onChange={(event) =>
                    onUpdateVariant(index, "ma_size", event.target.value)
                  }
                >
                  <option value="">Chọn size</option>
                  {options.sizes.map((item) => (
                    <option key={item.ma_size} value={item.ma_size}>
                      {item.ten_size}
                    </option>
                  ))}
                </select>
              </label>

              <label className="product-form-field">
                <span>SKU *</span>
                <input
                  value={variant.sku}
                  onChange={(event) =>
                    onUpdateVariant(index, "sku", event.target.value)
                  }
                  placeholder="Tự sinh nếu để trống"
                />
              </label>

              <label className="product-form-field">
                <span>Tồn kho</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={variant.so_luong_ton === 0 ? "" : variant.so_luong_ton}
                  placeholder="0"
                  onChange={(event) => {
                    const val = event.target.value.replace(/\D/g, "");
                    onUpdateVariant(index, "so_luong_ton", val ? Number(val) : 0);
                  }}
                />
              </label>

              <label className="product-form-field">
                <span>Giá riêng</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={variant.gia_rieng}
                  onChange={(event) => {
                    const val = event.target.value.replace(/\D/g, "");
                    onUpdateVariant(
                      index,
                      "gia_rieng",
                      val ? String(Number(val)) : ""
                    );
                  }}
                  placeholder="Không bắt buộc"
                />
              </label>

              <button
                type="button"
                className="product-remove-variant"
                onClick={() => onRemoveVariant(index)}
                disabled={variants.length === 1}
                title="Xóa biến thể"
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

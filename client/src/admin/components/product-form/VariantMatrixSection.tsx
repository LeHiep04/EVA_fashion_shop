import { Plus, Trash2 } from "lucide-react";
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
  onGenerateVariants: () => void;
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
  onGenerateVariants,
  onAddVariant,
  onUpdateVariant,
  onRemoveVariant,
}: VariantMatrixSectionProps) {
  const matrixCount = selectedColorsForGen.length * selectedSizesForGen.length;

  return (
    <section className="product-form-section">
      <div className="product-variant-heading">
        <div>
          <h3>Biến thể sản phẩm</h3>
          <p className="product-form-hint">
            Mỗi biến thể tương ứng với một màu sắc và kích thước.
          </p>
        </div>

        <button
          type="button"
          className="product-add-variant"
          onClick={onAddVariant}
        >
          <Plus size={16} />
          Thêm 1 biến thể
        </button>
      </div>

      <div className="variant-matrix-generator">
        <div className="variant-matrix-title">
          <h4>⚡ Chọn nhiều Màu & nhiều Size để tạo hàng loạt:</h4>
          <span style={{ fontSize: "12px", color: "#6b7280" }}>
            (Tự động kết hợp các màu và size được chọn)
          </span>
        </div>

        <div style={{ marginBottom: "10px" }}>
          <strong
            style={{
              fontSize: "12px",
              color: "#374151",
              display: "block",
              marginBottom: "6px",
            }}
          >
            1. Chọn các màu sắc:
          </strong>
          <div className="variant-matrix-chips">
            {options.colors.map((c) => {
              const isSelected = selectedColorsForGen.includes(c.ma_mau);
              return (
                <span
                  key={c.ma_mau}
                  className={`variant-chip ${isSelected ? "active" : ""}`}
                  onClick={() => onToggleColorForGen(c.ma_mau)}
                >
                  <span
                    className="variant-chip-color-dot"
                    style={{ background: c.ma_hex || "#888" }}
                  />
                  {c.ten_mau}
                </span>
              );
            })}
          </div>
        </div>

        <div style={{ marginBottom: "14px" }}>
          <strong
            style={{
              fontSize: "12px",
              color: "#374151",
              display: "block",
              marginBottom: "6px",
            }}
          >
            2. Chọn các kích thước (Size):
          </strong>
          <div className="variant-matrix-chips">
            {options.sizes.map((s) => {
              const isSelected = selectedSizesForGen.includes(s.ma_size);
              return (
                <span
                  key={s.ma_size}
                  className={`variant-chip ${isSelected ? "active" : ""}`}
                  onClick={() => onToggleSizeForGen(s.ma_size)}
                >
                  {s.ten_size}
                </span>
              );
            })}
          </div>
        </div>

        <div className="variant-matrix-actions">
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "13px", color: "#4b5563" }}>
              Tồn kho mặc định:
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={genDefaultStock}
              onChange={(e) => {
                const val = e.target.value.replace(/\D/g, "");
                onChangeGenDefaultStock(val ? Number(val) : 0);
              }}
              style={{
                width: "80px",
                padding: "4px 8px",
                border: "1px solid #d1d5db",
                borderRadius: "4px",
                textAlign: "center",
              }}
            />
          </div>

          <button
            type="button"
            className="variant-matrix-btn"
            onClick={onGenerateVariants}
          >
            + Tạo {matrixCount > 0 ? matrixCount : ""} biến thể ngay
          </button>
        </div>
      </div>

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
                required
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
                required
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
                placeholder="VD: EVA-001-S"
                required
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
              {variant.original_stock !== undefined && variant.so_luong_ton !== variant.original_stock &&
                <small>Tồn khi mở biểu mẫu {variant.original_stock}. Bạn đang điều chỉnh số lượng.</small>}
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
    </section>
  );
}

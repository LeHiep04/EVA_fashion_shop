import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { Product } from "../../types/product";
import { formatPrice, getProductPrice } from "../../services/productService";
import "../../styles/clothing-rack.css";

interface ClothingRackProps {
  products: Product[];
}

const GARMENTS = [
  { name: "Áo Blazer be", slug: "blazer_be", tag: "ĐƯỜNG MAY TINH TẾ" },
  { name: "Váy sơ mi be", slug: "vay_so_mi_be", tag: "MỀM MẠI" },
  { name: "Váy suông Minimal đen", slug: "vay_suong_minimal_den", tag: "TỐI GIẢN" },
  { name: "Chân váy xếp ly đen", slug: "chan_vay_xep_ly_den", tag: "CƠ BẢN" },
  { name: "Váy Y2K xám", slug: "vay_y2k_xam", tag: "PHONG CÁCH Y2K" },
] as const;

function normalizeName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const BASE = "/images/clothing-rack";

export default function ClothingRack({ products }: ClothingRackProps) {
  const [activeIndex, setActiveIndex] = useState(2);

  // Display all five editorial models. Only show database price/link when matched.
  const items = GARMENTS.map((garment) => ({
    ...garment,
    product: products.find((product) =>
      normalizeName(product.ten_sp) === normalizeName(garment.name) &&
      product.trang_thai !== "HIDDEN" &&
      product.trang_thai !== "OUT_OF_STOCK"
    ),
  }));

  const current = items[activeIndex];
  const currentLink = current.product
    ? `/products/${current.product.ma_sp}`
    : `/products?search=${encodeURIComponent(current.name)}`;

  const moveFocus = (direction: number) => {
    setActiveIndex((currentIndex) => (currentIndex + direction + items.length) % items.length);
  };

  return (
    <section className="eva-rack-editorial" aria-label="Bộ sưu tập EVA tương tác">
      <div className="container">
        <div className="eva-rack-heading">
          <span className="eva-rack-eyebrow">TỦ ĐỒ EVA — 2026</span>
          <h2>Khám phá tủ đồ EVA</h2>
        </div>

        <div className="eva-rack-scene">
          <div className="eva-rack-atmosphere" aria-hidden="true" />
          <span className="eva-rack-giant-type" aria-hidden="true">EVA</span>

          <div className="eva-rack-metal-rail" aria-hidden="true" />
          <div className="eva-rack-floor" aria-hidden="true" />
          <div className="eva-rack-floor-mark" aria-hidden="true">EVA</div>

          <div className="eva-rack-garments">
            {items.map((item, index) => {
              const isActive = index === activeIndex;
              return (
                <button
                  type="button"
                  key={item.slug}
                  className={`eva-rack-garment${isActive ? " active" : ""}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onFocus={() => setActiveIndex(index)}
                  onClick={() => setActiveIndex(index)}
                  aria-label={`Chọn ${item.name}`}
                  aria-pressed={isActive}
                >
                  <svg className="eva-rack-hanger" viewBox="0 0 120 80" fill="none" aria-hidden="true">
                    <path d="M60 28v-7c0-5 8-6 8-13 0-7-12-8-15 0" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
                    <path d="M60 28 7 68q-3 4 4 5h98q7-1 4-5L60 28Z" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" />
                  </svg>
                  <div className="eva-rack-garment-visual">
                    <img className="eva-rack-view-side" src={`${BASE}/${item.slug}_side.webp`} alt="" loading="lazy" draggable={false} />
                    <img className="eva-rack-view-front" src={`${BASE}/${item.slug}_front.webp`} alt={item.name} loading="lazy" draggable={false} />
                  </div>
                  <span className="eva-rack-garment-floor-shadow" aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <div className="eva-rack-scene-caption" aria-hidden="true">
            <span>	BỘ SƯU TẬP MÙA MỚI</span><span>KHÁM PHÁ BỘ SƯU TẬP</span>
          </div>
        </div>

        <div className="eva-rack-selected" aria-live="polite">
          <div className="eva-rack-selected-left">
            <span className="eva-rack-selected-index">0{activeIndex + 1} / 0{items.length} &nbsp;·&nbsp; {current.tag}</span>
            <h3>{current.name}</h3>
            {current.product && <strong>{formatPrice(getProductPrice(current.product))}</strong>}
          </div>
          <div className="eva-rack-selected-right">
            <button type="button" className="eva-rack-prevnext" onClick={() => moveFocus(-1)} aria-label="Sản phẩm trước"><ChevronLeft size={20}/></button>
            <button type="button" className="eva-rack-prevnext" onClick={() => moveFocus(1)} aria-label="Sản phẩm tiếp theo"><ChevronRight size={20}/></button>
            <Link to={currentLink} className="eva-rack-explore">Xem chi tiết <ArrowUpRight size={17}/></Link>
          </div>
        </div>
      </div>
    </section>
  );
}

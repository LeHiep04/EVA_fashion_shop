/**
 * [File]: ClothingRack.tsx
 * [Khu vực]: Component Trang chủ
 * [Mô tả]: Giá treo đồ tương tác trên trang chủ, liên kết trực tiếp sản phẩm thật từ Database
 * [Hàm / Thành phần chính]: ClothingRack, loadRack, data, items, matchedProduct, safeIndex, current, currentLink
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { Product } from "../../types/product";
import { formatPrice, getProductPrice } from "../../services/productService";
import {
  getPublicClothingRack,
  type ClothingRackItem,
} from "../../services/clothingRackService";
import { useStoreSettings } from "../../contexts/store-settings-context";
import { normalizeAlphanumeric } from "../../utils/text";
import "../../styles/clothing-rack.css";

interface ClothingRackProps {
  products: Product[];
}

const DEFAULT_GARMENTS: ClothingRackItem[] = [
  {
    ma_item: 1,
    ma_sp: null,
    ten_hien_thi: "Váy sơ mi be",
    nhan_hien_thi: "MỀM MẠI",
    anh_truoc: "/images/clothing-rack/vay_so_mi_be_front.webp",
    anh_nghieng: "/images/clothing-rack/vay_so_mi_be_side.webp",
    thu_tu: 1,
    trang_thai: 1,
  },
  {
    ma_item: 2,
    ma_sp: null,
    ten_hien_thi: "Áo Blazer be",
    nhan_hien_thi: "ĐƯỜNG MAY TINH TẾ",
    anh_truoc: "/images/clothing-rack/blazer_be_front.webp",
    anh_nghieng: "/images/clothing-rack/blazer_be_side.webp",
    thu_tu: 2,
    trang_thai: 1,
  },
  {
    ma_item: 3,
    ma_sp: null,
    ten_hien_thi: "Váy suông Minimal đen",
    nhan_hien_thi: "TỐI GIẢN",
    anh_truoc: "/images/clothing-rack/vay_suong_minimal_den_front.webp",
    anh_nghieng: "/images/clothing-rack/vay_suong_minimal_den_side.webp",
    thu_tu: 3,
    trang_thai: 1,
  },
  {
    ma_item: 4,
    ma_sp: null,
    ten_hien_thi: "Chân váy xếp ly đen",
    nhan_hien_thi: "CƠ BẢN",
    anh_truoc: "/images/clothing-rack/chan_vay_xep_ly_den_front.webp",
    anh_nghieng: "/images/clothing-rack/chan_vay_xep_ly_den_side.webp",
    thu_tu: 4,
    trang_thai: 1,
  },
  {
    ma_item: 5,
    ma_sp: null,
    ten_hien_thi: "Váy Y2K xám",
    nhan_hien_thi: "PHONG CÁCH Y2K",
    anh_truoc: "/images/clothing-rack/vay_y2k_xam_front.webp",
    anh_nghieng: "/images/clothing-rack/vay_y2k_xam_side.webp",
    thu_tu: 5,
    trang_thai: 1,
  },
];

export default function ClothingRack({ products }: ClothingRackProps) {
  const { settings } = useStoreSettings();
  const [rackItems, setRackItems] = useState<ClothingRackItem[]>(DEFAULT_GARMENTS);
  const [activeIndex, setActiveIndex] = useState(2);

  useEffect(() => {
    let mounted = true;
    async function loadRack() {
      try {
        const data = await getPublicClothingRack();
        if (mounted && Array.isArray(data) && data.length > 0) {
          setRackItems(data);
          setActiveIndex((prev) =>
            prev >= data.length ? Math.floor(data.length / 2) : prev
          );
        }
      } catch {
        // Giữ danh sách mặc định nếu server chưa sẵn sàng
      }
    }
    void loadRack();
    return () => {
      mounted = false;
    };
  }, []);

  if (rackItems.length === 0) {
    return null;
  }

  const items = rackItems.map((garment) => {
    const matchedProduct =
      (garment.ma_sp
        ? products.find((p) => p.ma_sp === garment.ma_sp)
        : undefined) ||
      products.find(
        (product) =>
          normalizeAlphanumeric(product.ten_sp) ===
            normalizeAlphanumeric(garment.ten_hien_thi) &&
          product.trang_thai !== "HIDDEN" &&
          product.trang_thai !== "OUT_OF_STOCK"
      );

    return {
      ...garment,
      product: matchedProduct,
    };
  });

  const safeIndex = Math.min(activeIndex, items.length - 1);
  const current = items[safeIndex];
  const currentLink = current.product
    ? `/products/${current.product.ma_sp}`
    : current.ma_sp
      ? `/products/${current.ma_sp}`
      : `/products?search=${encodeURIComponent(current.ten_hien_thi)}`;

  const currentPrice = current.product
    ? getProductPrice(current.product)
    : current.gia_khuyen_mai ?? current.gia ?? null;

  const brandName = (settings.ten_thuong_hieu?.trim() || "EVA").toUpperCase();

  const moveFocus = (direction: number) => {
    setActiveIndex((currentIndex) => (currentIndex + direction + items.length) % items.length);
  };

  return (
    <section className="eva-rack-editorial" aria-label={`Bộ sưu tập ${brandName} tương tác`}>
      <div className="container">
        <div className="eva-rack-heading">
          <span className="eva-rack-eyebrow">TỦ ĐỒ {brandName} — 2026</span>
          <h2>Khám phá tủ đồ {brandName}</h2>
        </div>

        <div className="eva-rack-scene">
          <div className="eva-rack-atmosphere" aria-hidden="true" />
          <span className="eva-rack-giant-type" aria-hidden="true">{brandName}</span>

          <div className="eva-rack-metal-rail" aria-hidden="true" />
          <div className="eva-rack-floor" aria-hidden="true" />
          <div className="eva-rack-floor-mark" aria-hidden="true">{brandName}</div>

          <div className="eva-rack-garments">
            {items.map((item, index) => {
              const isActive = index === safeIndex;
              return (
                <button
                  type="button"
                  key={item.ma_item}
                  className={`eva-rack-garment${isActive ? " active" : ""}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onFocus={() => setActiveIndex(index)}
                  onClick={() => setActiveIndex(index)}
                  aria-label={`Chọn ${item.ten_hien_thi}`}
                  aria-pressed={isActive}
                >
                  <svg className="eva-rack-hanger" viewBox="0 0 120 80" fill="none" aria-hidden="true">
                    <path d="M60 28v-7c0-5 8-6 8-13 0-7-12-8-15 0" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
                    <path d="M60 28 7 68q-3 4 4 5h98q7-1 4-5L60 28Z" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" />
                  </svg>
                  <div className="eva-rack-garment-visual">
                    <img className="eva-rack-view-side" src={item.anh_nghieng} alt="" loading="lazy" draggable={false} />
                    <img className="eva-rack-view-front" src={item.anh_truoc} alt={item.ten_hien_thi} loading="lazy" draggable={false} />
                  </div>
                  <span className="eva-rack-garment-floor-shadow" aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <div className="eva-rack-scene-caption" aria-hidden="true">
            <span>BỘ SƯU TẬP MÙA MỚI</span><span>KHÁM PHÁ BỘ SƯU TẬP</span>
          </div>
        </div>

        <div className="eva-rack-selected" aria-live="polite">
          <div className="eva-rack-selected-left">
            <span className="eva-rack-selected-index">
              {String(safeIndex + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}
              {current.nhan_hien_thi ? `  ·  ${current.nhan_hien_thi}` : ""}
            </span>
            <h3>{current.ten_hien_thi}</h3>
            {currentPrice !== null && <strong>{formatPrice(currentPrice)}</strong>}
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

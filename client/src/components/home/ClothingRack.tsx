import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import type { ClothingRackItem } from "../../types/clothingRack";
import { getClothingRack } from "../../services/clothingRackService";
import { formatPrice, getProductPrice } from "../../services/productService";
import { useFlashSale } from "../../hooks/useFlashSale";
import "../../styles/clothing-rack.css";

type RackLoad = { status: "loading" | "error" } | { status: "ready"; items: ClothingRackItem[] };

export default function ClothingRack() {
  const { priceVersion } = useFlashSale();
  const [rack, setRack] = useState<RackLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getClothingRack(controller.signal).then((items) => {
      if (!controller.signal.aborted) setRack({ status: "ready", items });
    }).catch(() => {
      if (!controller.signal.aborted) setRack({ status: "error" });
    });
    return () => controller.abort();
  }, [attempt, priceVersion]);

  return (
    <section className="eva-rack-editorial" aria-label="Bộ sưu tập EVA tương tác">
      <div className="container">
        <div className="eva-rack-heading">
          <span className="eva-rack-eyebrow">TỦ ĐỒ EVA — 2026</span>
          <h2>Khám phá tủ đồ EVA</h2>
        </div>

        {rack.status === "loading" && <p className="eva-rack-status" role="status">Đang tải tủ đồ…</p>}
        {rack.status === "error" && (
          <div className="eva-rack-status">
            <p role="alert">Không thể tải tủ đồ EVA.</p>
            <button type="button" className="eva-rack-retry" onClick={() => {
              setRack({ status: "loading" });
              setAttempt((value) => value + 1);
            }}>Thử lại</button>
          </div>
        )}
        {rack.status === "ready" && (rack.items.length
          ? <ClothingRackScene items={rack.items} />
          : <p className="eva-rack-status" role="status">Tủ đồ EVA chưa có trang phục.</p>)}
      </div>
    </section>
  );
}

function detailPath(item: ClothingRackItem) {
  return item.product ? `/products/${item.product.ma_sp}` : null;
}

function ClothingRackScene({ items }: { items: ClothingRackItem[] }) {
  const count = items.length;
  const [selectedIndex, setSelectedIndex] = useState(Math.min(2, Math.floor(count / 2)));
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const garments = useRef<HTMLDivElement>(null);
  const current = items[selectedIndex] ?? items[0];
  const currentPath = detailPath(current);

  const moveSelection = (direction: number) => {
    const index = (selectedIndex + direction + count) % count;
    setSelectedIndex(index);

    const rail = garments.current;
    const garment = rail?.children[index] as HTMLElement | undefined;
    if (rail && garment && rail.scrollWidth > rail.clientWidth) {
      rail.scrollTo({
        left: garment.offsetLeft + (garment.offsetWidth - rail.clientWidth) / 2,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    }
  };

  return (
    <>
      <div className="eva-rack-scene">
        <div className="eva-rack-atmosphere" aria-hidden="true" />
        <span className="eva-rack-giant-type" aria-hidden="true">EVA</span>

        <div className="eva-rack-metal-rail" aria-hidden="true" />
        <div className="eva-rack-floor" aria-hidden="true" />
        <div className="eva-rack-floor-mark" aria-hidden="true">EVA</div>

        <div ref={garments} className={`eva-rack-garments${count <= 3 ? " is-compact" : ""}${count > 5 ? " is-scrollable" : ""}`}>
          {items.map((item, index) => {
            const select = () => setSelectedIndex(index);
            const itemPath = detailPath(item);
            const garmentProps = {
              className: `eva-rack-garment${index === hoveredIndex ? " is-hovered" : ""}`,
              onPointerEnter: (event: PointerEvent<HTMLElement>) => {
                if (event.pointerType === "touch") return;
                setHoveredIndex(index);
                select();
              },
              onPointerLeave: () => setHoveredIndex(null),
              onPointerCancel: () => setHoveredIndex(null),
              onFocus: select,
            };
            const visual = (
              <>
                <svg className="eva-rack-hanger" viewBox="0 0 120 80" fill="none" aria-hidden="true">
                  <path d="M60 28v-7c0-5 8-6 8-13 0-7-12-8-15 0" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
                  <path d="M60 28 7 68q-3 4 4 5h98q7-1 4-5L60 28Z" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" />
                </svg>
                <span className="eva-rack-garment-visual">
                  <img className="eva-rack-view-side" src={item.side_image_url} alt="" loading="lazy" draggable={false} />
                  <img className="eva-rack-view-front" src={item.front_image_url} alt="" loading="lazy" draggable={false} />
                </span>
                <span className="eva-rack-garment-floor-shadow" aria-hidden="true" />
              </>
            );

            return itemPath ? (
              <Link key={item.id} {...garmentProps} to={itemPath} aria-label={`Xem chi tiết ${item.ten_hien_thi}`}>
                {visual}
              </Link>
            ) : (
              <button key={item.id} {...garmentProps} type="button" onClick={select} aria-label={`Chọn ${item.ten_hien_thi}`} aria-pressed={index === selectedIndex}>
                {visual}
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
          <span className="eva-rack-selected-index">
            {String(selectedIndex + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
            {current.nhan_mo_ta && ` · ${current.nhan_mo_ta}`}
          </span>
          <h3>{current.ten_hien_thi}</h3>
          {current.product && <strong>{formatPrice(getProductPrice(current.product))}</strong>}
        </div>
        <div className="eva-rack-selected-right">
          <button type="button" className="eva-rack-prevnext" disabled={count === 1} onClick={() => moveSelection(-1)} aria-label="Sản phẩm trước"><ChevronLeft size={20}/></button>
          <button type="button" className="eva-rack-prevnext" disabled={count === 1} onClick={() => moveSelection(1)} aria-label="Sản phẩm tiếp theo"><ChevronRight size={20}/></button>
          {currentPath ? (
            <Link to={currentPath} className="eva-rack-explore">Xem chi tiết <ArrowUpRight size={17}/></Link>
          ) : (
            <span className="eva-rack-explore eva-rack-explore-unavailable">Chưa có liên kết chi tiết</span>
          )}
        </div>
      </div>
    </>
  );
}

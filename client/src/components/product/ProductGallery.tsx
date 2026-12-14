import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import type { Product } from "../../types/product";
import { getProductImage, resolveProductImageUrl } from "../../services/productService";
import ProductImageZoom from "./ProductImageZoom";
import "../../styles/product-gallery.css";

function GalleryImage({ src, alt, zoom = false }: { src: string | null; alt: string; zoom?: boolean }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <span className="product-gallery-placeholder">
        <ImageOff size={alt ? 32 : 18} aria-hidden="true" />
        {alt && <span>Ảnh này hiện không tải được.</span>}
      </span>
    );
  }

  if (zoom) return <ProductImageZoom src={src} alt={alt} onError={() => setFailed(true)} />;
  return <img src={src} alt={alt} loading={alt ? "eager" : "lazy"} onError={() => setFailed(true)} />;
}

export default function ProductGallery({ product, selectedId, onSelect }: {
  product: Product; selectedId: number | null; onSelect: (id: number | null) => void;
}) {
  const thumbnailStrip = useRef<HTMLDivElement>(null);
  const activeThumbnail = useRef<HTMLButtonElement>(null);
  const savedImages = product.images ?? [];
  const images = savedImages.length
    ? savedImages.map((image) => ({ id: image.ma_anh, src: resolveProductImageUrl(image.url_anh) }))
    : [{ id: null, src: getProductImage(product) }];

  const selectedIndex = images.findIndex((image) => image.id === selectedId);
  const mainIndex = savedImages.findIndex((image) => Number(image.la_anh_chinh) === 1);
  const activeIndex = selectedIndex < 0 ? Math.max(0, mainIndex) : selectedIndex;
  const current = images[activeIndex];
  const count = images.length;

  useEffect(() => {
    const strip = thumbnailStrip.current;
    const button = activeThumbnail.current;
    if (!strip || !button) return;

    const viewport = strip.getBoundingClientRect();
    const thumbnail = button.getBoundingClientRect();
    if (thumbnail.left < viewport.left) strip.scrollLeft += thumbnail.left - viewport.left;
    else if (thumbnail.right > viewport.right) strip.scrollLeft += thumbnail.right - viewport.right;
  }, [activeIndex]);

  const move = (direction: number) => {
    const index = (activeIndex + direction + count) % count;
    onSelect(images[index].id);
  };

  return (
    <section className="product-gallery" aria-label={`Ảnh sản phẩm ${product.ten_sp}`}>
      <div className="detail-image product-gallery-stage">
        <GalleryImage key={`${current.id}:${current.src}`} src={current.src} alt={`${product.ten_sp} · Ảnh ${activeIndex + 1}`} zoom />

        {count > 1 && (
          <>
            <button type="button" className="product-gallery-nav product-gallery-prev" aria-label="Ảnh trước" onClick={() => move(-1)}>
              <ChevronLeft size={20} />
            </button>
            <button type="button" className="product-gallery-nav product-gallery-next" aria-label="Ảnh sau" onClick={() => move(1)}>
              <ChevronRight size={20} />
            </button>
          </>
        )}
        <span className="product-gallery-counter" role="status" aria-label="Vị trí ảnh">{activeIndex + 1} / {count}</span>
      </div>

      {savedImages.length > 0 && (
        <div className="product-gallery-thumbnails" role="group" aria-label="Ảnh thu nhỏ" ref={thumbnailStrip}>
          {images.map((image, index) => (
            <button
              type="button"
              className="product-gallery-thumbnail"
              key={image.id}
              ref={index === activeIndex ? activeThumbnail : undefined}
              aria-label={`Xem ảnh ${index + 1}`}
              aria-pressed={index === activeIndex}
              onClick={() => onSelect(image.id)}
            >
              <GalleryImage key={image.src} src={image.src} alt="" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

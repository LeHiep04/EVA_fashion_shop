import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "../../styles/product-image-zoom.css";

const zoom = 2.6;
const viewportInset = 12;
const previewGap = 16;
const desktopHover = "(min-width: 651px) and (hover: hover) and (pointer: fine)";
const clamp = (value: number, lower: number, upper: number) => Math.max(lower, Math.min(value, upper));
const translate = (x: number, y: number) => `translate3d(${x}px, ${y}px, 0)`;

export default function ProductImageZoom({ src, alt, onError }: { src: string; alt: string; onError: () => void }) {
  const imageRef = useRef<HTMLImageElement>(null);
  const lensRef = useRef<HTMLSpanElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const magnifiedRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const image = imageRef.current;
    const lens = lensRef.current;
    const preview = previewRef.current;
    const magnified = magnifiedRef.current;
    if (!image || !lens || !preview || !magnified) return;

    const media = window.matchMedia(desktopHover);
    let point: { x: number; y: number } | null = null;
    let frame: number | null = null;

    const hide = () => { lens.hidden = true; preview.hidden = true; };
    const stop = () => {
      point = null;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      hide();
    };

    const paint = () => {
      frame = null;
      if (!point || !media.matches || !image.complete || !image.naturalWidth || !image.naturalHeight) return hide();
      if (document.elementFromPoint(point.x, point.y) !== image) return stop();

      const box = image.getBoundingClientRect();
      // The gallery always uses centered object-fit: contain, so empty bands lie outside these bounds.
      const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      const insetX = (box.width - width) / 2;
      const insetY = (box.height - height) / 2;
      const x = point.x - box.left - insetX;
      const y = point.y - box.top - insetY;
      if (x < 0 || x >= width || y < 0 || y >= height) return hide();

      const { clientWidth, clientHeight } = document.documentElement;
      const left = box.right + previewGap;
      const previewWidth = Math.min(440, clientWidth - viewportInset - left, width * zoom);
      const previewHeight = Math.min(500, clientHeight - viewportInset * 2, height * zoom);
      if (previewWidth <= 0 || previewHeight <= 0) return hide();
      const top = clamp(box.top, viewportInset, clientHeight - previewHeight - viewportInset);

      const lensWidth = previewWidth / zoom;
      const lensHeight = previewHeight / zoom;
      const cropX = clamp(x - lensWidth / 2, 0, width - lensWidth);
      const cropY = clamp(y - lensHeight / 2, 0, height - lensHeight);

      Object.assign(lens.style, { width: `${lensWidth}px`, height: `${lensHeight}px`, transform: translate(insetX + cropX, insetY + cropY) });
      Object.assign(preview.style, { left: `${left}px`, top: `${top}px`, width: `${previewWidth}px`, height: `${previewHeight}px` });
      const source = image.currentSrc || image.src;
      if (magnified.src !== source) magnified.src = source;
      Object.assign(magnified.style, { width: `${width * zoom}px`, height: `${height * zoom}px`, transform: translate(-cropX * zoom, -cropY * zoom) });
      lens.hidden = false;
      preview.hidden = false;
    };

    const schedule = () => {
      if (point && frame === null) frame = requestAnimationFrame(paint);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || !media.matches) return stop();
      point = { x: event.clientX, y: event.clientY };
      schedule();
    };

    image.addEventListener("pointerenter", move);
    image.addEventListener("pointermove", move);
    image.addEventListener("pointerleave", stop);
    image.addEventListener("pointercancel", stop);
    image.addEventListener("load", schedule);
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("blur", stop);
    media.addEventListener("change", stop);
    return () => {
      stop();
      image.removeEventListener("pointerenter", move);
      image.removeEventListener("pointermove", move);
      image.removeEventListener("pointerleave", stop);
      image.removeEventListener("pointercancel", stop);
      image.removeEventListener("load", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("blur", stop);
      media.removeEventListener("change", stop);
    };
  }, []);

  return (
    <div className="product-image-zoom">
      <img ref={imageRef} src={src} alt={alt} loading="eager" draggable={false} onError={onError} />
      <span ref={lensRef} className="product-image-zoom-lens" aria-hidden="true" hidden />
      {createPortal(
        <div ref={previewRef} className="product-image-zoom-preview" aria-hidden="true" hidden>
          <img ref={magnifiedRef} alt="" draggable={false} />
        </div>,
        document.body,
      )}
    </div>
  );
}

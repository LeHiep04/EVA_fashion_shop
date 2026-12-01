import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { getBanners } from "../../services/bannerService";
import type { Banner } from "../../types/banner";
import { storefrontUrl } from "../../utils/storefrontUrl";

import "../../styles/hero-slider.css";

type HeroState = { status: "loading" | "error" } | { status: "ready"; slides: Banner[] };

export default function HeroSlider() {
  const [state, setState] = useState<HeroState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getBanners(controller.signal).then((slides) => {
      if (!controller.signal.aborted) setState({ status: "ready", slides });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ status: "error" });
    });
    return () => controller.abort();
  }, [attempt]);

  if (state.status === "ready" && state.slides.length) return <HeroCarousel slides={state.slides} />;

  return (
    <section className="hero-slider-status" aria-label="Ảnh giới thiệu">
      {state.status === "loading" && <p role="status">Đang tải ảnh giới thiệu…</p>}
      {state.status === "ready" && <p role="status">Hiện chưa có ảnh giới thiệu.</p>}
      {state.status === "error" && (
        <>
          <p role="alert">Không thể tải ảnh giới thiệu.</p>
          <button type="button" onClick={() => {
            setState({ status: "loading" });
            setAttempt((value) => value + 1);
          }}>Thử lại</button>
        </>
      )}
    </section>
  );
}

function slideIndex(slides: Banner[], id: number | null) {
  return Math.max(0, slides.findIndex((slide) => slide.id === id));
}

function nextId(slides: Banner[], id: number | null, direction: number) {
  if (!slides.length) return null;
  return slides[(slideIndex(slides, id) + direction + slides.length) % slides.length].id;
}

function HeroCarousel({ slides }: { slides: Banner[] }) {
  const [activeId, setActiveId] = useState<number | null>(null);
  const current = slideIndex(slides, activeId);
  const multiple = slides.length > 1;

  useEffect(() => {
    if (slides.length < 2) return;
    const timer = window.setInterval(() => setActiveId((id) => nextId(slides, id, 1)), 5000);
    return () => window.clearInterval(timer);
  }, [slides]);

  return (
    <section className="hero-slider" aria-label="Ảnh giới thiệu">
      {slides.map((slide, index) => {
        const active = index === current;
        const link = active && slide.button ? storefrontUrl(slide.link) : null;
        const cta = <>{slide.button}<ArrowRight size={17} /></>;
        return (
          <div key={slide.id} className={`hero-slide${active ? " active" : ""}`} aria-hidden={!active}>
            <img className="hero-image" src={slide.image_url} alt={slide.title} />
            <div className="hero-overlay" />
            <div className="hero-content">
              {slide.eyebrow && <span className="hero-eyebrow">{slide.eyebrow}</span>}
              <h1>{slide.title}</h1>
              {slide.description && <p>{slide.description}</p>}
              {link && (link.startsWith("/")
                ? <Link to={link} className="primary-button">{cta}</Link>
                : <a href={link} className="primary-button">{cta}</a>)}
            </div>
          </div>
        );
      })}

      {multiple && (
        <div className="hero-controls">
          <div className="hero-pagination">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => setActiveId(slide.id)}
                className={`hero-dot${index === current ? " active" : ""}`}
                aria-label={`Chuyển đến ảnh giới thiệu ${index + 1}`}
                aria-current={index === current ? "true" : undefined}
              />
            ))}
          </div>
          <div className="hero-navigation">
            <span className="hero-index">
              {String(current + 1).padStart(2, "0")} / {String(slides.length).padStart(2, "0")}
            </span>
            <button type="button" className="hero-nav" onClick={() => setActiveId((id) => nextId(slides, id, -1))} aria-label="Ảnh giới thiệu trước">
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <button type="button" className="hero-nav" onClick={() => setActiveId((id) => nextId(slides, id, 1))} aria-label="Ảnh giới thiệu tiếp theo">
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

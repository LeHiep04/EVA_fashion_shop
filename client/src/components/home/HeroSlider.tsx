import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";

import "../../styles/hero-slider.css";

const slides = [
  {
    id: 1,
    image:
      "https://images.unsplash.com/photo-1483985988355-763728e1935b?w=2000",
    eyebrow: "BỘ SƯU TẬP MỚI · 2026",
    title: "Vẻ đẹp của bạn, phong cách của riêng bạn.",
    description:
      "Khám phá những thiết kế tinh tế, hiện đại và tìm thấy phiên bản tuyệt vời nhất của chính mình.",
    button: "KHÁM PHÁ NGAY",
    link: "/products",
  },
  {
    id: 2,
    image:
      "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=2000",
    eyebrow: "PHONG CÁCH ĐƯỜNG PHỐ EVA",
    title: "Tự tin thể hiện cá tính.",
    description:
      "Khẳng định phong cách riêng với những thiết kế trẻ trung và năng động.",
    button: "MUA SẮM NGAY",
    link: "/products",
  },
  {
    id: 3,
    image:
      "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=2000",
    eyebrow: "BỘ SƯU TẬP TỐI GIẢN EVA",
    title: "Đơn giản nhưng khác biệt.",
    description:
      "Tìm kiếm vẻ đẹp tinh tế từ những thiết kế tối giản và thanh lịch.",
    button: "KHÁM PHÁ PHONG CÁCH",
    link: "/#phong-cach",
  },
];

function HeroSlider() {
  const [currentSlide, setCurrentSlide] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length);
    }, 5000);

    return () => window.clearInterval(timer);
  }, []);

  const nextSlide = () => {
    setCurrentSlide((prev) => (prev + 1) % slides.length);
  };

  const prevSlide = () => {
    setCurrentSlide(
      (prev) => (prev - 1 + slides.length) % slides.length
    );
  };

  return (
    <section className="hero hero-slider">
      {slides.map((slide, index) => (
        <div
          key={slide.id}
          className={`hero-slide ${
            index === currentSlide ? "active" : ""
          }`}
          aria-hidden={index !== currentSlide}
        >
          <img
            className="hero-image"
            src={slide.image}
            alt={slide.title}
          />

          <div className="hero-overlay" />

          <div className="hero-content">
            <span className="hero-eyebrow">
              {slide.eyebrow}
            </span>

            <h1>{slide.title}</h1>

            <p>{slide.description}</p>

            {index === currentSlide && (
              <Link to={slide.link} className="primary-button">
                {slide.button}
                <ArrowRight size={17} />
              </Link>
            )}
          </div>
        </div>
      ))}

      <button
        type="button"
        className="hero-nav hero-prev"
        onClick={prevSlide}
        aria-label="Ảnh giới thiệu trước"
      >
        <ChevronLeft size={24} />
      </button>

      <button
        type="button"
        className="hero-nav hero-next"
        onClick={nextSlide}
        aria-label="Ảnh giới thiệu tiếp theo"
      >
        <ChevronRight size={24} />
      </button>

      <div className="hero-pagination">
        {slides.map((slide, index) => (
          <button
            key={slide.id}
            type="button"
            onClick={() => setCurrentSlide(index)}
            className={`hero-dot ${
              index === currentSlide ? "active" : ""
            }`}
            aria-label={`Chuyển đến ảnh giới thiệu ${index + 1}`}
            aria-current={index === currentSlide ? "true" : undefined}
          />
        ))}
      </div>

      <div className="hero-index">
        {String(currentSlide + 1).padStart(2, "0")} /{" "}
        {String(slides.length).padStart(2, "0")}
      </div>
    </section>
  );
}

export default HeroSlider;

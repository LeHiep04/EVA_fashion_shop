/**
 * [File]: HeroSlider.tsx
 * [Khu vực]: Component Trang chủ
 * [Mô tả]: Slider ảnh bìa đầu trang chủ tự trượt 5 giây/lần, lấy dữ liệu động từ /api/banners
 * [Hàm / Thành phần chính]: defaultSlides, HeroSlider, activeSlides, timer, nextSlide, prevSlide
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { getPublicBanners, type Banner } from "../../services/dashboardService";

import "../../styles/hero-slider.css";

const defaultSlides = [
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
  const [banners, setBanners] = useState<Banner[]>([]);

  useEffect(() => {
    let isMounted = true;
    getPublicBanners()
      .then((data) => {
        if (isMounted && data.length > 0) {
          setBanners(data);
        }
      })
      .catch((err) => {
        console.warn("Không thể tải banner từ server, sử dụng banner mặc định:", err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const activeSlides =
    banners.length > 0
      ? banners.map((b) => ({
          id: b.ma_banner,
          image: b.url_anh || b.duong_dan_local || "",
          eyebrow: b.eyebrow || "BỘ SƯU TẬP EVA",
          title: b.tieu_de,
          description: b.mo_ta || "",
          button: b.nut_bam || "KHÁM PHÁ NGAY",
          link: b.link_dieu_huong || "/products",
        }))
      : defaultSlides;

  useEffect(() => {
    if (activeSlides.length <= 1) return;
    const timer = window.setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % activeSlides.length);
    }, 5000);

    return () => window.clearInterval(timer);
  }, [activeSlides.length]);

  const nextSlide = () => {
    setCurrentSlide((prev) => (prev + 1) % activeSlides.length);
  };

  const prevSlide = () => {
    setCurrentSlide(
      (prev) => (prev - 1 + activeSlides.length) % activeSlides.length
    );
  };

  return (
    <section className="hero hero-slider">
      {activeSlides.map((slide, index) => (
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
        {activeSlides.map((slide, index) => (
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
        {String(activeSlides.length).padStart(2, "0")}
      </div>
    </section>
  );
}

export default HeroSlider;

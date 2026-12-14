/**
 * [File]: StyleSection.tsx
 * [Khu vực]: Component Trang chủ
 * [Mô tả]: Khối giới thiệu 4 phong cách thời trang (Tối giản, Đường phố, Y2K, Công sở)
 * [Hàm / Thành phần chính]: styles, StyleSection
 */
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import "../../styles/style-section.css";

const styles = [
  {
    name: "Tối giản",
    subtitle: "Tinh giản, thanh lịch",
    description:
      "Ưu tiên những thiết kế tối giản, gam màu trung tính và đường nét tinh tế. Ít nhưng chất lượng, dễ phối trong mọi hoàn cảnh.",
    image:
      "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=900&q=85",
  },
  {
    name: "Đường phố",
    subtitle: "Năng động, cá tính",
    description:
      "Phong cách đường phố với phom dáng rộng, cách phối nhiều lớp và những điểm nhấn cá tính.",
    image:
      "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=900&q=85",
  },
  {
    name: "Y2K",
    subtitle: "Nổi bật, thời thượng",
    description:
      "Cảm hứng thời trang đầu những năm 2000 với màu sắc nổi bật, kiểu dáng độc đáo và sự phá cách đầy thú vị.",
    image:
      "https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=900&q=85",
  },
  {
    name: "Công sở",
    subtitle: "Hiện đại, chuyên nghiệp",
    description:
      "Sự kết hợp giữa nét thanh lịch công sở và tinh thần thời trang hiện đại, phù hợp cho công việc lẫn những buổi gặp gỡ.",
    image:
      "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85",
  },
];

export default function StyleSection() {
  return (
    <section
      id="phong-cach"
      className="section container style-section"
      aria-labelledby="style-heading"
      tabIndex={-1}
    >
      <div className="section-heading">
        <h2 id="style-heading">Khám phá phong cách</h2>
      </div>

      <div className="styles-grid">
        {styles.map((style) => (
          <article className="style-card" key={style.name}>
            <Link
              to="/products"
              className="style-card-image"
              aria-label={`Khám phá sản phẩm phong cách ${style.name}`}
            >
              <img src={style.image} alt="" loading="lazy" />
            </Link>
            <div className="style-card-content">
              <h3>{style.name}</h3>
              <span className="style-card-subtitle">{style.subtitle}</span>
              <p>{style.description}</p>
              <Link to="/products" className="text-link">
                Khám phá sản phẩm <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

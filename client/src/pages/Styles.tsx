import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";
import "../styles/styles-page.css";

const styles = [
  {
    name: "Minimalist",
    subtitle: "Tinh giản, thanh lịch",
    description:
      "Ưu tiên những thiết kế tối giản, gam màu trung tính và đường nét tinh tế. Ít nhưng chất lượng, dễ phối trong mọi hoàn cảnh.",
    image:
      "https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=900&q=85",
    tag: "LESS IS MORE",
  },
  {
    name: "Streetwear",
    subtitle: "Năng động, cá tính",
    description:
      "Phong cách đường phố với form rộng, layering và những điểm nhấn cá tính. Thể hiện chất riêng qua cách phối đồ.",
    image:
      "https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=900&q=85",
    tag: "EXPRESS YOURSELF",
  },
  {
    name: "Y2K",
    subtitle: "Nổi bật, thời thượng",
    description:
      "Cảm hứng thời trang đầu những năm 2000 với màu sắc nổi bật, kiểu dáng độc đáo và sự phá cách đầy thú vị.",
    image:
      "https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=900&q=85",
    tag: "RETRO VIBES",
  },
  {
    name: "Office Chic",
    subtitle: "Hiện đại, chuyên nghiệp",
    description:
      "Sự kết hợp giữa nét thanh lịch công sở và tinh thần thời trang hiện đại, phù hợp cho công việc lẫn những buổi gặp gỡ.",
    image:
      "https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=900&q=85",
    tag: "MODERN ELEGANCE",
  },
];

const Styles = () => {
  return (
    <main className="styles-page">
      {/* Hero */}
      <section className="styles-hero">
        <div className="styles-hero-content">
          <span className="styles-eyebrow">EVA STYLE JOURNAL</span>

          <h1>
            Khám phá phong cách
            <br />
            <span>của riêng bạn.</span>
          </h1>

          <p>
            Mỗi phong cách là một cách kể câu chuyện về chính bạn.
            Tìm cảm hứng, khám phá những điều mới mẻ và tự tin thể hiện
            cá tính qua từng outfit.
          </p>

          <Link to="/products" className="styles-hero-button">
            Khám phá bộ sưu tập
            <ArrowRight size={18} />
          </Link>
        </div>

        <div className="styles-hero-image">
          <img
            src="https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1200&q=90"
            alt="EVA fashion editorial"
          />

          <div className="styles-hero-caption">
            <span>YOUR STYLE</span>
            <strong>Your own story.</strong>
          </div>
        </div>
      </section>

      {/* Style cards */}
      <section className="styles-explore">
        <div className="styles-section-heading">
          <span className="styles-eyebrow">FIND YOUR INSPIRATION</span>
          <h2>Chọn phong cách bạn yêu thích</h2>
          <p>
            Khám phá những xu hướng và tìm kiếm cảm hứng phù hợp
            với cá tính của bạn.
          </p>
        </div>

        <div className="styles-grid">
          {styles.map((style, index) => (
            <article className="style-card" key={style.name}>
              <Link
                to="/products"
                className="style-card-image"
                aria-label={`Khám phá ${style.name}`}
              >
                <img src={style.image} alt={style.name} loading="lazy" />

                <span className="style-card-number">
                  0{index + 1}
                </span>

                <span className="style-card-tag">{style.tag}</span>
              </Link>

              <div className="style-card-content">
                <div>
                  <h3>{style.name}</h3>
                  <span className="style-card-subtitle">
                    {style.subtitle}
                  </span>
                </div>

                <p>{style.description}</p>

                <Link to="/products" className="style-card-link">
                  Khám phá sản phẩm
                  <ArrowRight size={16} />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="styles-cta">
        <div className="styles-cta-icon">
          <Sparkles size={26} />
        </div>

        <span className="styles-eyebrow">YOUR PERSONAL STYLE</span>

        <h2>Không biết phong cách nào phù hợp với bạn?</h2>

        <p>
          Khám phá các sản phẩm tại EVA và tìm cảm hứng để tạo nên
          phong cách riêng của mình.
        </p>

        <Link to="/products" className="styles-cta-button">
          Bắt đầu khám phá
          <ArrowRight size={18} />
        </Link>
      </section>
    </main>
  );
};

export default Styles;
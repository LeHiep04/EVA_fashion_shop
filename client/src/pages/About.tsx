/**
 * [File]: About.tsx
 * [Khu vực]: Trang Thông tin
 * [Mô tả]: Trang giới thiệu thương hiệu EVA Fashion Shop
 * [Hàm / Thành phần chính]: About
 */
import { Link } from "react-router-dom";
import { ArrowRight, Heart, Sparkles, Shirt } from "lucide-react";
import "../styles/about-page.css";

const About = () => {
  return (
    <main className="about-page">
      {/* Hero */}
      <section className="about-hero">
        <div className="about-hero-image">
          <img
            src="https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1400&q=90"
            alt="Bộ sưu tập thời trang EVA"
          />
        </div>

        <div className="about-hero-content">
          <span className="about-eyebrow">VỀ EVA</span>

          <h1>
            Thời trang là cách
            <br />
            <em>bạn kể câu chuyện</em>
            <br />
            của chính mình.
          </h1>

          <p>
            EVA tin rằng phong cách không chỉ nằm ở những gì bạn mặc,
            mà còn là cách bạn thể hiện cá tính, cảm xúc và sự tự tin
            của bản thân.
          </p>

          <Link to="/products" className="about-button">
            Khám phá EVA
            <ArrowRight size={18} />
          </Link>
        </div>
      </section>

      {/* Brand story */}
      <section className="about-story">
        <div className="about-story-image">
          <img
            src="https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=900&q=85"
            alt="Trang phục thể hiện phong cách cá nhân"
            loading="lazy"
          />
        </div>

        <div className="about-story-content">
          <span className="about-eyebrow">CÂU CHUYỆN CỦA EVA</span>

          <h2>Không chỉ là quần áo. Đó là phong cách sống.</h2>

          <p>
            EVA ra đời với mong muốn mang đến những lựa chọn thời trang
            giúp mỗi người dễ dàng tìm thấy phong cách phù hợp với mình.
          </p>

          <p>
            Từ những thiết kế tối giản đến các bộ trang phục cá tính, EVA hướng
            đến sự đa dạng, linh hoạt và tính ứng dụng trong cuộc sống
            hàng ngày.
          </p>

          <p>
            Chúng tôi mong muốn mỗi sản phẩm không chỉ giúp bạn đẹp hơn,
            mà còn khiến bạn cảm thấy tự tin khi là chính mình.
          </p>
        </div>
      </section>

      {/* Values */}
      <section className="about-values">
        <div className="about-section-heading">
          <span className="about-eyebrow">GIÁ TRỊ CỦA EVA</span>
          <h2>Điều EVA hướng đến</h2>
        </div>

        <div className="about-values-grid">
          <article className="about-value-card">
            <div className="about-value-icon">
              <Heart size={25} />
            </div>

            <h3>Chất riêng</h3>

            <p>
              Tôn trọng cá tính riêng và khuyến khích mỗi người tự tin
              thể hiện bản thân thông qua thời trang.
            </p>
          </article>

          <article className="about-value-card">
            <div className="about-value-icon">
              <Sparkles size={25} />
            </div>

            <h3>Không ngừng sáng tạo</h3>

            <p>
              Cập nhật xu hướng, khám phá những ý tưởng mới và tạo nên
              trải nghiệm mua sắm thú vị.
            </p>
          </article>

          <article className="about-value-card">
            <div className="about-value-icon">
              <Shirt size={25} />
            </div>

            <h3>Ứng dụng & linh hoạt</h3>

            <p>
              Hướng đến những sản phẩm dễ phối, phù hợp nhiều hoàn cảnh
              và giúp bạn xây dựng tủ đồ theo cách riêng.
            </p>
          </article>
        </div>
      </section>

      {/* Brand statement */}
      <section className="about-statement">
        <span className="about-eyebrow">THANH LỊCH & PHONG CÁCH</span>

        <h2>
          Là chính mình.
          <br />
          Tỏa sáng theo cách riêng.
        </h2>

        <p>
          Hãy để thời trang trở thành ngôn ngữ của riêng bạn.
        </p>

        <Link to="/#phong-cach" className="about-button">
          Khám phá phong cách
          <ArrowRight size={18} />
        </Link>
      </section>
    </main>
  );
};

export default About;

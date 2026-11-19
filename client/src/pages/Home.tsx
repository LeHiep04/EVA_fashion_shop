import { useEffect, useState } from "react";

import {
  getProducts,
  getProductImage,
  getProductPrice,
  formatPrice,
} from "../services/productService";

import type { Product } from "../types/product";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Sparkles,
  Truck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import HeroSlider from "../components/home/HeroSlider";

const categories = [
  {
    name: "Áo",
    subtitle: "Thanh lịch mỗi ngày",
    image:
      "https://images.unsplash.com/photo-1598554747436-c9293d6a588f?w=700",
    link: "/products?category=ao",
  },
  {
    name: "Quần",
    subtitle: "Tự tin thể hiện cá tính",
    image:
      "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?w=700",
    link: "/products?category=quan",
  },
  {
    name: "Váy",
    subtitle: "Nét đẹp đầy cuốn hút",
    image:
      "https://images.unsplash.com/photo-1566174053879-31528523f8ae?w=700",
    link: "/products?category=vay",
  },
  {
    name: "Phụ kiện",
    subtitle: "Hoàn thiện phong cách",
    image:
      "https://images.unsplash.com/photo-1611652022419-a9419f74343d?w=700",
    link: "/products?category=phu-kien",
  },
];


const Home = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  useEffect(() => {
    let mounted = true;

    const loadProducts = async () => {
      try {
        const data = await getProducts();

        if (mounted) {
          setProducts(
            data
              .filter(
                (product) =>
                  product.trang_thai !== "HIDDEN" &&
                  product.trang_thai !== "OUT_OF_STOCK"
              )
              .slice(0, 8)
          );
        }
      } catch (error) {
        console.error("Lỗi tải sản phẩm nổi bật:", error);
      } finally {
        if (mounted) {
          setLoadingProducts(false);
        }
      }
    };

    loadProducts();

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="home-page">
      {/* Hero Banner Slider */}
      <HeroSlider />

      {/* Benefits */}
      <section className="benefits container">
        <div>
          <Truck />
          <span>
            <strong>Giao hàng toàn quốc</strong>
            <small>Nhanh chóng và tiện lợi</small>
          </span>
        </div>

        <div>
          <RefreshCw />
          <span>
            <strong>Đổi trả dễ dàng</strong>
            <small>Hỗ trợ đổi trả trong 7 ngày</small>
          </span>
        </div>

        <div>
          <ShieldCheck />
          <span>
            <strong>Chất lượng đảm bảo</strong>
            <small>Chọn lọc từng sản phẩm</small>
          </span>
        </div>
      </section>

      {/* Categories */}
      <section className="section container">
        <div className="section-heading">
          <div>
            <span className="section-eyebrow">EXPLORE EVA</span>
            <h2>Khám phá danh mục</h2>
            <p>Những lựa chọn dành riêng cho phong cách của bạn.</p>
          </div>

          <Link to="/products" className="text-link">
            Xem tất cả <ArrowUpRight size={18} />
          </Link>
        </div>

        <div className="category-grid">
          {categories.map((category) => (
            <Link
              to={category.link}
              className="category-card"
              key={category.name}
            >
              <img src={category.image} alt={category.name} />
              <div className="category-info">
                <span>{category.subtitle}</span>
                <h3>{category.name}</h3>
                <span className="category-arrow">
                  <ArrowUpRight size={20} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured products */}
      <section className="section featured-section">
        <div className="container">
          <div className="section-heading">
            <div>
              <span className="section-eyebrow">OUR SELECTION</span>
              <h2>Sản phẩm nổi bật</h2>
              <p>Những thiết kế được yêu thích tại EVA.</p>
            </div>

            <Link to="/products" className="text-link">
              Xem tất cả <ArrowUpRight size={18} />
            </Link>
          </div>

          <div className="product-grid">
            {loadingProducts ? (
              <p>Đang tải sản phẩm...</p>
            ) : products.length === 0 ? (
              <p>Chưa có sản phẩm nổi bật.</p>
            ) : (
              products.map((product) => (
                <Link
                  to={`/products/${product.ma_sp}`}
                  className="product-card"
                  key={product.ma_sp}
                >
                  <div className="product-image">
                    <img
                      src={getProductImage(product)}
                      alt={product.ten_sp}
                      loading="lazy"
                    />

                    <span className="product-label">
                      {product.trang_thai === "ON_SALE"
                        ? "SALE"
                        : "NEW"}
                    </span>
                  </div>

                  <div className="product-info">
                    <h3>{product.ten_sp}</h3>

                    <div className="product-prices">
                      <strong>
                        {formatPrice(getProductPrice(product))}
                      </strong>

                      {product.gia_khuyen_mai != null && (
                        <del>{formatPrice(product.gia)}</del>
                      )}
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </section>

      {/* AI consultation */}
      <section className="ai-section container">
        <div className="ai-image">
          <img
            src="https://images.unsplash.com/photo-1485230895905-ec40ba36b9bc?w=1000"
            alt="Personal fashion styling"
          />
        </div>

        <div className="ai-content">
          <span className="section-eyebrow">
            <Sparkles size={15} /> EVA PERSONAL STYLIST
          </span>

          <h2>
            Mặc đẹp hơn,
            <br />
            theo cách của riêng bạn.
          </h2>

          <p>
            Chưa biết hôm nay nên mặc gì? Hãy để trợ lý AI của EVA
            lắng nghe sở thích, gợi ý trang phục và giúp bạn phối
            những bộ đồ phù hợp với phong cách cá nhân.
          </p>

          <Link to="/styles" className="primary-button">
            KHÁM PHÁ PHONG CÁCH <ArrowRight size={17} />
          </Link>
        </div>
      </section>

      {/* Newsletter */}
      <section className="newsletter">
        <span className="section-eyebrow">STAY CONNECTED</span>
        <h2>Nhận cảm hứng thời trang từ EVA</h2>
        <p>Cập nhật bộ sưu tập mới và ưu đãi dành riêng cho bạn.</p>

        <form
          className="newsletter-form"
          onSubmit={(event) => event.preventDefault()}
        >
          <input type="email" placeholder="Nhập email của bạn" />
          <button type="submit">ĐĂNG KÝ</button>
        </form>
      </section>
    </div>
  );
};

export default Home;

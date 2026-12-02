import { useEffect } from "react";

import {
  getProducts,
  getProductImage,
  getProductPrice,
  formatPrice,
} from "../services/productService";

import { Link, useLocation } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Sparkles,
  Truck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import HeroSlider from "../components/home/HeroSlider";
import FlashSaleBanner from "../components/home/FlashSaleBanner";
import ClothingRack from "../components/home/ClothingRack";
import StyleSection from "../components/home/StyleSection";
import { shopCategories } from "../data/shopCategories";
import { useProductQuery } from "../hooks/useProductQuery";
import { useFlashSale } from "../hooks/useFlashSale";
import { ProductGridSkeleton } from "../components/product/ProductCardSkeleton";
import ProductLoadError from "../components/product/ProductLoadError";

const FEATURED_PRODUCT_COUNT = 8;

const Home = () => {
  const { priceVersion } = useFlashSale();
  const { data: products, loading, error, retry } = useProductQuery(
    getProducts, "Không thể tải sản phẩm nổi bật.", priceVersion,
  );
  const { hash, key } = useLocation();

  useEffect(() => {
    if (hash === "#phong-cach") {
      const section = document.getElementById("phong-cach");
      section?.scrollIntoView();
      section?.focus({ preventScroll: true });
    }
  }, [hash, key]);

  const featuredProducts = (products ?? [])
    .filter((product) => product.trang_thai !== "HIDDEN" && product.trang_thai !== "OUT_OF_STOCK")
    .slice(0, FEATURED_PRODUCT_COUNT);

  return (
    <div className="home-page">
      <HeroSlider />
      <FlashSaleBanner />
       <section className="benefits container" aria-label="Dịch vụ mua sắm tại EVA">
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

      <ClothingRack />
      
      <section className="section container">
        <div className="section-heading">
          <div>
            <h2>Khám phá danh mục</h2>
          </div>

          <Link to="/products" className="text-link">
            Xem tất cả <ArrowUpRight size={18} />
          </Link>
        </div>

        <div className="category-grid">
          {shopCategories.map((category) => (
            <Link
              to={`/products?category=${category.slug}`}
              className="category-card"
              key={category.slug}
            >
              <img src={category.image} alt="" loading="lazy" decoding="async" />
              <div className="category-info">
                <div>
                  <h3>{category.name}</h3>
                  <p>{category.subtitle}</p>
                </div>
                <span className="category-arrow" aria-hidden="true">
                  <ArrowUpRight size={17} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      
      <StyleSection />

      

      <section className="section featured-section">
        <div className="container">
          <div className="section-heading">
            <div>
              <h2>Sản phẩm nổi bật</h2>
            </div>

            <Link to="/products" className="text-link">
              Xem tất cả <ArrowUpRight size={18} />
            </Link>
          </div>

          {loading ? (
            <ProductGridSkeleton count={FEATURED_PRODUCT_COUNT} label="Đang tải sản phẩm nổi bật…" />
          ) : error ? (
            <ProductLoadError message={error} onRetry={retry} />
          ) : featuredProducts.length === 0 ? (
            <p role="status">Chưa có sản phẩm nổi bật.</p>
          ) : (
            <div className="product-grid">
              {featuredProducts.map((product) => (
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
                      {product.sale_campaign ? "FLASH SALE" : product.trang_thai === "ON_SALE"
                        ? "GIẢM GIÁ"
                        : "MỚI"}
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
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="ai-section container">
        <div className="ai-image">
          <img
            src="https://images.unsplash.com/photo-1485230895905-ec40ba36b9bc?w=1000"
            alt=""
            loading="lazy"
          />
        </div>

        <div className="ai-content">
          <span className="section-eyebrow">
            <Sparkles size={15} /> TRỢ LÝ THỜI TRANG EVA AI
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

          <Link to="/#phong-cach" className="primary-button">
            KHÁM PHÁ PHONG CÁCH <ArrowRight size={17} />
          </Link>
        </div>
      </section>


      <section className="newsletter">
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

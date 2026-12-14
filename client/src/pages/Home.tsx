/**
 * [File]: Home.tsx
 * [Khu vực]: Trang Khách hàng
 * [Mô tả]: Trang chủ: HeroSlider, FlashSaleBanner, danh mục, StyleSection, ClothingRack và 8 sản phẩm nổi bật
 * [Hàm / Thành phần chính]: getCuratedCategoryCover, lower, getFallbackCategoryImage, Home, section, loadHomeData, activeProducts, curatedCover
 */
import { useEffect, useState } from "react";

import {
  getProducts,
  getProductImage,
  getProductPrice,
  formatPrice,
} from "../services/productService";
import { getActiveCategories } from "../services/categoryService";

import type { Category } from "../types/category";
import type { Product } from "../types/product";
import { Link, useLocation, useNavigate } from "react-router-dom";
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
import "../styles/flash-sale.css";
import { shopCategories } from "../data/shopCategories";

const getCuratedCategoryCover = (name: string): string | null => {
  const lower = name.trim().toLowerCase();
  if (lower === "áo" || lower.startsWith("áo ")) {
    return shopCategories[0].image;
  }
  if (lower === "quần" || lower.startsWith("quần ")) {
    return shopCategories[1].image;
  }
  if (lower === "váy" || lower.startsWith("váy ") || lower.includes("đầm")) {
    return shopCategories[2].image;
  }
  if (lower.includes("phụ kiện")) {
    return shopCategories[3].image;
  }
  return null;
};

const getFallbackCategoryImage = (name: string) => {
  return getCuratedCategoryCover(name) || shopCategories[0].image;
};

const Home = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [allActiveProducts, setAllActiveProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [newsletterEmail, setNewsletterEmail] = useState("");
  const { hash, key } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (hash === "#phong-cach") {
      const section = document.getElementById("phong-cach");
      section?.scrollIntoView();
      section?.focus({ preventScroll: true });
    }
  }, [hash, key]);

  useEffect(() => {
    let mounted = true;

    const loadHomeData = async () => {
      try {
        const [productData, categoryData] = await Promise.all([
          getProducts(),
          getActiveCategories().catch(() => [] as Category[]),
        ]);

        if (mounted) {
          const activeProducts = productData.filter(
            (product) =>
              product.trang_thai !== "HIDDEN" &&
              product.trang_thai !== "OUT_OF_STOCK"
          );
          setAllActiveProducts(activeProducts);
          setProducts(activeProducts.slice(0, 8));
          setCategories(categoryData);
        }
      } catch (error) {
        console.error("Lỗi tải dữ liệu trang chủ:", error);
      } finally {
        if (mounted) {
          setLoadingProducts(false);
        }
      }
    };

    loadHomeData();

    return () => {
      mounted = false;
    };
  }, []);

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
          {categories.length > 0
            ? categories.map((category) => {
                const curatedCover = getCuratedCategoryCover(category.ten_dm);
                const representativeProduct = allActiveProducts.find(
                  (p) => Number(p.ma_dm) === category.ma_dm
                );
                const cardImage =
                  curatedCover ||
                  (representativeProduct
                    ? getProductImage(representativeProduct)
                    : getFallbackCategoryImage(category.ten_dm));
                const subtitle =
                  category.mo_ta?.trim() ||
                  (Number(category.so_san_pham) > 0
                    ? `${category.so_san_pham} thiết kế nổi bật`
                    : "Bộ sưu tập EVA");

                return (
                  <Link
                    to={`/products?category=${category.ma_dm}`}
                    className="category-card"
                    key={category.ma_dm}
                  >
                    <img src={cardImage} alt={category.ten_dm} loading="lazy" />
                    <div className="category-info">
                      <span>{subtitle}</span>
                      <h3>{category.ten_dm}</h3>
                      <span className="category-arrow">
                        <ArrowUpRight size={20} />
                      </span>
                    </div>
                  </Link>
                );
              })
            : shopCategories.map((category) => (
                <Link
                  to={`/products?category=${category.slug}`}
                  className="category-card"
                  key={category.slug}
                >
                  <img src={category.image} alt={category.name} loading="lazy" />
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

      
      <StyleSection />

      {!loadingProducts && <ClothingRack products={products} />}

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
              ))
            )}
          </div>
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
          onSubmit={(event) => {
            event.preventDefault();
            const trimmedEmail = newsletterEmail.trim();
            navigate("/register", {
              state: trimmedEmail ? { email: trimmedEmail } : undefined,
            });
          }}
        >
          <input
            type="email"
            placeholder="Nhập email của bạn"
            value={newsletterEmail}
            onChange={(event) => setNewsletterEmail(event.target.value)}
          />
          <button type="submit">ĐĂNG KÝ</button>
        </form>
      </section>
    </div>
  );
};

export default Home;

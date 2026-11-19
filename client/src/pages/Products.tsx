
import { useEffect, useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import {
  getProducts,
  getProductImage,
  getProductPrice,
  formatPrice,
} from "../services/productService";
import type { Product } from "../types/product";

const PRODUCTS_PER_PAGE = 12;

const Products = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchParams, setSearchParams] = useSearchParams();

  const keyword = searchParams.get("search") || "";
  const initialCategory = searchParams.get("category") || "all";

  const [category, setCategory] = useState(initialCategory);
  const [maxPrice, setMaxPrice] = useState("all");
  const [sort, setSort] = useState("newest");
  const [currentPage, setCurrentPage] = useState(1);

  // Tải danh sách sản phẩm
  useEffect(() => {
    const loadProducts = async () => {
      try {
        setLoading(true);
        const data = await getProducts();
        setProducts(data);
        setError("");
      } catch (err) {
        console.error(err);
        setError("Không thể tải sản phẩm. Hãy kiểm tra Backend.");
      } finally {
        setLoading(false);
      }
    };

    loadProducts();
  }, []);

  // Lọc và sắp xếp sản phẩm
  const filteredProducts = useMemo(() => {
    let result = [...products];

    // Tìm kiếm theo tên
    if (keyword.trim()) {
      const search = keyword.toLowerCase().trim();

      result = result.filter((product) =>
        product.ten_sp.toLowerCase().includes(search)
      );
    }

    // Lọc theo giá
    if (maxPrice === "300") {
      result = result.filter(
        (product) => getProductPrice(product) < 300000
      );
    } else if (maxPrice === "700") {
      result = result.filter(
        (product) =>
          getProductPrice(product) >= 300000 &&
          getProductPrice(product) <= 700000
      );
    }

    // Lọc theo danh mục
    if (category !== "all") {
      const categoryKeywords: Record<string, string[]> = {
        ao: ["áo", "ao"],
        quan: ["quần", "quan"],
        vay: ["váy", "vay"],
        "phu-kien": ["phụ kiện", "phu kien"],
      };

      const keywords = categoryKeywords[category] || [];

      result = result.filter((product) => {
        const name = product.ten_sp.toLowerCase();
        return keywords.some((word) => name.includes(word));
      });
    }

    // Sắp xếp
    if (sort === "price-asc") {
      result.sort(
        (a, b) => getProductPrice(a) - getProductPrice(b)
      );
    } else if (sort === "price-desc") {
      result.sort(
        (a, b) => getProductPrice(b) - getProductPrice(a)
      );
    } else if (sort === "popular") {
      result.sort((a, b) => b.luot_ban - a.luot_ban);
    } else {
      result.sort((a, b) => b.ma_sp - a.ma_sp);
    }

    return result;
  }, [products, keyword, category, maxPrice, sort]);


  // Tính toán phân trang
  const totalPages = Math.ceil(
    filteredProducts.length / PRODUCTS_PER_PAGE
  );

  const startIndex = (currentPage - 1) * PRODUCTS_PER_PAGE;

  const currentProducts = filteredProducts.slice(
    startIndex,
    startIndex + PRODUCTS_PER_PAGE
  );

  return (
    <div className="products-page">
      <div className="products-banner">
        <span>DISCOVER YOUR STYLE</span>
        <h1>Bộ sưu tập EVA</h1>
        <p>Khám phá phong cách dành riêng cho bạn.</p>
      </div>

      <div className="container products-container">
        <div className="products-heading">
          <div>
            <span className="section-eyebrow">EVA COLLECTION</span>
            <h2>Tất cả sản phẩm</h2>
            <p>{filteredProducts.length} sản phẩm</p>
          </div>
        </div>

        <div className="products-toolbar">
          <div className="product-search">
            <Search size={18} />
            <input
              value={keyword}
              onChange={(event) => {
                const value = event.target.value;
                setCurrentPage(1);

                setSearchParams((prev) => {
                  const params = new URLSearchParams(prev);

                  if (value.trim()) {
                    params.set("search", value);
                  } else {
                    params.delete("search");
                  }

                  return params;
                });
              }}
              placeholder="Tìm kiếm sản phẩm..."
            />
          </div>

          <div className="product-filters">
            <SlidersHorizontal size={17} />

            <select
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="all">Tất cả danh mục</option>
              <option value="ao">Áo</option>
              <option value="quan">Quần</option>
              <option value="vay">Váy</option>
              <option value="phu-kien">Phụ kiện</option>
            </select>

            <select
              value={maxPrice}
              onChange={(event) => {
                setMaxPrice(event.target.value);
                setCurrentPage(1);
             }}
            >
              <option value="all">Tất cả mức giá</option>
              <option value="300">Dưới 300.000đ</option>
              <option value="700">300.000đ - 700.000đ</option>
            </select>

            <select
              value={sort}
              onChange={(event) => {
                setSort(event.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="newest">Mới nhất</option>
              <option value="popular">Bán chạy</option>
              <option value="price-asc">Giá tăng dần</option>
              <option value="price-desc">Giá giảm dần</option>
            </select>
          </div>
        </div>

        {loading && (
          <div className="products-message">
            Đang tải sản phẩm...
          </div>
        )}

        {!loading && error && (
          <div className="products-message error-message">
            {error}
          </div>
        )}

        {!loading && !error && filteredProducts.length === 0 && (
          <div className="products-message">
            Không tìm thấy sản phẩm phù hợp.
          </div>
        )}

        {!loading && !error && filteredProducts.length > 0 && (
          <>
            <div className="product-grid">
              {currentProducts.map((product) => (
                <Link
                  to={`/products/${product.ma_sp}`}
                  className="product-card"
                  key={product.ma_sp}
                >
                  <div className="product-image">
                    <img
                      src={getProductImage(product)}
                      alt={product.ten_sp}
                    />

                    {product.trang_thai === "NEW" && (
                      <span className="product-label">NEW</span>
                    )}

                    {product.trang_thai === "ON_SALE" && (
                      <span className="product-label">SALE</span>
                    )}

                    {product.trang_thai === "OUT_OF_STOCK" && (
                      <span className="product-label">HẾT HÀNG</span>
                    )}
                  </div>

                  <div className="product-info">
                    <h3>{product.ten_sp}</h3>

                    <div className="product-prices">
                      <strong>
                        {formatPrice(getProductPrice(product))}
                      </strong>

                      {product.gia_khuyen_mai !== null &&
                        product.gia_khuyen_mai !== undefined && (
                          <del>{formatPrice(product.gia)}</del>
                        )}
                    </div>
                  </div>
                </Link>
              ))}
            </div>

            {/* Phân trang */}
            {totalPages > 1 && (
              <div className="pagination">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() =>
                    setCurrentPage((prev) => prev - 1)
                  }
                >
                  ‹
                </button>

                {Array.from({ length: totalPages }, (_, index) => (
                  <button
                    type="button"
                    key={index + 1}
                    className={
                      currentPage === index + 1 ? "active" : ""
                    }
                    onClick={() => setCurrentPage(index + 1)}
                  >
                    {index + 1}
                  </button>
                ))}

                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() =>
                    setCurrentPage((prev) => prev + 1)
                  }
                >
                  ›
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Products;


import { useEffect, useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { shopCategories } from "../data/shopCategories";
import { getCategories } from "../services/categoryService";
import {
  getProducts,
  getProductImage,
  getProductPrice,
  formatPrice,
} from "../services/productService";
import type { Product } from "../types/product";

const PRODUCTS_PER_PAGE = 12;

const normalizeCategoryName = (name: string) =>
  name.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

const Products = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categoryNames, setCategoryNames] = useState<Map<number, string> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchParams, setSearchParams] = useSearchParams();
  const { key } = useLocation();

  const keyword = searchParams.get("search") || "";
  const categorySlug = searchParams.get("category");
  const category = shopCategories.find(({ slug }) => slug === categorySlug);

  const [maxPrice, setMaxPrice] = useState("all");
  const [sort, setSort] = useState("newest");
  const [pageSelection, setPageSelection] = useState({ key, page: 1 });
  const currentPage = pageSelection.key === key ? pageSelection.page : 1;
  const setCurrentPage = (page: number) => setPageSelection({ key, page });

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
        setError("Không thể tải sản phẩm. Vui lòng thử lại sau.");
      } finally {
        setLoading(false);
      }
    };

    loadProducts();
    getCategories()
      .then((categories) => {
        setCategoryNames(new Map(categories.map(({ ma_dm, ten_dm }) => [ma_dm, ten_dm])));
      })
      .catch(() => setCategoryNames(new Map()));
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
    if (category) {
      const categoryPattern = new RegExp(`\\b${normalizeCategoryName(category.name)}\\b`);
      result = result.filter((product) => {
        const categoryName = product.ma_dm == null
          ? undefined
          : categoryNames?.get(product.ma_dm);
        return categoryPattern.test(normalizeCategoryName(categoryName ?? product.ten_sp));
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
  }, [products, keyword, category, categoryNames, maxPrice, sort]);

  const loadingResults = loading || Boolean(category && !categoryNames && !error);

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
        <span>KHÁM PHÁ PHONG CÁCH CỦA RIÊNG BẠN</span>
        <h1>Bộ sưu tập EVA</h1>
        <p>Khám phá phong cách dành riêng cho bạn.</p>
      </div>

      <div className="container products-container">
        <div className="products-heading">
          <div>
            <span className="section-eyebrow">BỘ SƯU TẬP EVA</span>
            <h2>{category?.name ?? "Tất cả sản phẩm"}</h2>
            {!loadingResults && !error && <p>{filteredProducts.length} sản phẩm</p>}
          </div>
        </div>

        <div className="products-toolbar">
          <div className="product-search">
            <Search size={18} />
            <input
              value={keyword}
              onChange={(event) => {
                const value = event.target.value;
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
              aria-label="Danh mục"
              value={category?.slug ?? "all"}
              onChange={(event) => {
                const value = event.target.value;
                setSearchParams((prev) => {
                  const params = new URLSearchParams(prev);

                  if (value === "all") {
                    params.delete("category");
                  } else {
                    params.set("category", value);
                  }

                  return params;
                });
              }}
            >
              <option value="all">Tất cả danh mục</option>
              {shopCategories.map(({ slug, name }) => (
                <option key={slug} value={slug}>{name}</option>
              ))}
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

        {loadingResults && (
          <div className="products-message">
            Đang tải sản phẩm...
          </div>
        )}

        {!loadingResults && error && (
          <div className="products-message error-message">
            {error}
          </div>
        )}

        {!loadingResults && !error && filteredProducts.length === 0 && (
          <div className="products-message">
            Không tìm thấy sản phẩm phù hợp.
          </div>
        )}

        {!loadingResults && !error && filteredProducts.length > 0 && (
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
                      <span className="product-label">MỚI</span>
                    )}

                    {product.trang_thai === "ON_SALE" && (
                      <span className="product-label">GIẢM GIÁ</span>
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
                  onClick={() => setCurrentPage(currentPage - 1)}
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
                  onClick={() => setCurrentPage(currentPage + 1)}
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

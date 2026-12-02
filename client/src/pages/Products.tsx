
import { useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { shopCategories } from "../data/shopCategories";
import { shopStyles } from "../data/shopStyles";
import { getCategories } from "../services/categoryService";
import {
  getProducts,
  getProductImage,
  getProductOptions,
  getProductPrice,
  formatPrice,
} from "../services/productService";
import { useProductQuery } from "../hooks/useProductQuery";
import { useFlashSale } from "../hooks/useFlashSale";
import { ProductGridSkeleton } from "../components/product/ProductCardSkeleton";
import ProductLoadError from "../components/product/ProductLoadError";

const PRODUCTS_PER_PAGE = 12;
const loadCategories = (signal: AbortSignal) => getCategories("", signal);
const loadStyles = async (signal: AbortSignal) => {
  const { styles } = await getProductOptions(signal);
  if (!Array.isArray(styles)) throw new Error("Dữ liệu phong cách không hợp lệ.");
  return styles;
};

const normalizeCategoryName = (name: string) =>
  name.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

const Products = () => {
  const { priceVersion } = useFlashSale();
  const { data: products, loading, error: productError, retry: retryProducts } = useProductQuery(
    getProducts, "Không thể tải danh sách sản phẩm.", priceVersion,
  );
  const { data: categories, loading: categoriesLoading, error: categoryError, retry: retryCategories } = useProductQuery(
    loadCategories, "Không thể tải danh mục để lọc sản phẩm.",
  );
  const { data: styleOptions, loading: stylesLoading } = useProductQuery(
    loadStyles, "Không thể tải danh sách phong cách.",
  );
  const categoryNames = useMemo(() => new Map<number, string>(
    categories?.map(({ ma_dm, ten_dm }) => [ma_dm, ten_dm]),
  ), [categories]);

  const [searchParams, setSearchParams] = useSearchParams();
  const { key } = useLocation();

  const keyword = searchParams.get("search") || "";
  const categorySlug = searchParams.get("category");
  const category = shopCategories.find(({ slug }) => slug === categorySlug);
  const requestedCategoryId = Number(searchParams.get("categoryId"));
  const categoryId = Number.isSafeInteger(requestedCategoryId) && requestedCategoryId > 0
    ? requestedCategoryId : null;
  const styleSlug = searchParams.get("style");
  const hasStyleFilter = styleSlug !== null;
  const style = shopStyles.find(({ slug }) => slug === styleSlug);
  const invalidStyle = hasStyleFilter && !style;
  const styleOption = styleOptions?.find(({ ten_phong_cach }) =>
    ten_phong_cach.trim().toLowerCase() === style?.slug
  );
  const styleId = styleOption?.ma_phong_cach ?? (
    !stylesLoading && !styleOptions ? style?.fallbackId : undefined
  );

  const [maxPrice, setMaxPrice] = useState("all");
  const [sort, setSort] = useState("newest");
  const [pageSelection, setPageSelection] = useState({ key, page: 1 });
  const requestedPage = pageSelection.key === key ? pageSelection.page : 1;
  const setCurrentPage = (page: number) => setPageSelection({ key, page });

  // Lọc và sắp xếp sản phẩm
  const filteredProducts = useMemo(() => {
    if (hasStyleFilter && styleId == null) return [];

    let result = [...(products ?? [])];
    if (styleId != null) {
      result = result.filter((product) => product.ma_phong_cach === styleId);
    }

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
    if (categoryId != null) {
      result = result.filter((product) => product.ma_dm === categoryId);
    } else if (category) {
      const categoryPattern = new RegExp(`\\b${normalizeCategoryName(category.name)}\\b`);
      result = result.filter((product) => {
        const categoryName = product.ma_dm == null
          ? undefined
          : categoryNames.get(product.ma_dm);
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
  }, [products, keyword, category, categoryId, categoryNames, hasStyleFilter, styleId, maxPrice, sort]);

  const error = invalidStyle ? undefined : productError ?? (category ? categoryError : undefined);
  const loadingResults = !invalidStyle && (
    loading || (!error && Boolean((category && categoriesLoading) || (style && stylesLoading)))
  );
  const heading = style
    ? `Phong cách ${style.name}`
    : invalidStyle
      ? "Phong cách không hợp lệ"
      : (categoryId ? categoryNames.get(categoryId) : category?.name) ?? "Tất cả sản phẩm";

  // Tính toán phân trang
  const totalPages = Math.ceil(
    filteredProducts.length / PRODUCTS_PER_PAGE
  );
  const currentPage = Math.min(requestedPage, Math.max(1, totalPages));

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
            <h2>{heading}</h2>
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
              value={categoryId ? String(categoryId) : category?.slug ?? "all"}
              onChange={(event) => {
                const value = event.target.value;
                setSearchParams((prev) => {
                  const params = new URLSearchParams(prev);
                  params.delete("categoryId");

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
              {categoryId && <option value={categoryId}>{categoryNames.get(categoryId) ?? "Danh mục Flash Sale"}</option>}
              {shopCategories.map(({ slug, name }) => (
                <option key={slug} value={slug}>{name}</option>
              ))}
            </select>

            <select
              aria-label="Phong cách"
              value={style?.slug ?? (invalidStyle ? "invalid" : "")}
              onChange={(event) => {
                const value = event.target.value;
                setSearchParams((prev) => {
                  const params = new URLSearchParams(prev);

                  if (value) {
                    params.set("style", value);
                  } else {
                    params.delete("style");
                  }

                  return params;
                });
              }}
            >
              <option value="">Tất cả phong cách</option>
              {invalidStyle && <option value="invalid" disabled>Phong cách không hợp lệ</option>}
              {shopStyles.map(({ slug, name }) => (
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
          <ProductGridSkeleton count={PRODUCTS_PER_PAGE} label="Đang tải sản phẩm…" />
        )}

        {!loadingResults && error && (
          <ProductLoadError message={error} onRetry={productError ? retryProducts : retryCategories} />
        )}

        {!loadingResults && !error && filteredProducts.length === 0 && (
          <div className="products-message" role="status">
            {invalidStyle
              ? "Liên kết có phong cách không hợp lệ. Bạn có thể chọn lại trong bộ lọc Phong cách."
              : "Không tìm thấy sản phẩm phù hợp với bộ lọc đã chọn."}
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

                    {product.sale_campaign && product.trang_thai !== "OUT_OF_STOCK" && (
                      <span className="product-label">FLASH SALE</span>
                    )}
                    {!product.sale_campaign && product.trang_thai === "NEW" && (
                      <span className="product-label">MỚI</span>
                    )}

                    {!product.sale_campaign && product.trang_thai === "ON_SALE" && (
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

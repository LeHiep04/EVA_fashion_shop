/**
 * [File]: Products.tsx
 * [Khu vực]: Trang Khách hàng
 * [Mô tả]: Trang danh sách sản phẩm: tìm kiếm IME tiếng Việt, lọc danh mục/giá, sắp xếp và phân trang 12 SP
 * [Hàm / Thành phần chính]: PRODUCTS_PER_PAGE, hasVietnameseDiacritics, splitWords, Products, urlSearch, categoryParam, selectedCategory, legacyCategory
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { shopCategories } from "../data/shopCategories";
import { getCategories } from "../services/categoryService";
import {
  getProducts,
  getProductImage,
  getProductPrice,
  formatPrice,
} from "../services/productService";
import { normalizeVietnamese } from "../utils/text";
import type { Category } from "../types/category";
import type { Product } from "../types/product";

const PRODUCTS_PER_PAGE = 12;

const hasVietnameseDiacritics = (value: string) =>
  /[\u0300-\u036f]/u.test(value.normalize("NFD")) || /[đĐ]/.test(value);

const splitWords = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .split(/[\s\-_/.,()]+/)
    .filter(Boolean);

const Products = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryNames, setCategoryNames] = useState<Map<number, string> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchParams, setSearchParams] = useSearchParams();
  const { key } = useLocation();

  const urlSearch = searchParams.get("search") || "";
  const categoryParam = searchParams.get("category");
  const selectedCategory = categories.find(
    ({ ma_dm }) => String(ma_dm) === categoryParam
  );
  const legacyCategory = !selectedCategory
    ? shopCategories.find(({ slug }) => slug === categoryParam)
    : undefined;

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [prevUrlSearch, setPrevUrlSearch] = useState(urlSearch);
  const [lastSyncedSearch, setLastSyncedSearch] = useState(urlSearch);
  const isComposingRef = useRef(false);

  // Đồng bộ khi URL search thay đổi từ bên ngoài (ví dụ thanh tìm kiếm Header)
  if (urlSearch !== prevUrlSearch) {
    setPrevUrlSearch(urlSearch);
    if (urlSearch !== lastSyncedSearch) {
      setSearchInput(urlSearch);
      setLastSyncedSearch(urlSearch);
    }
  }

  const [maxPrice, setMaxPrice] = useState("all");
  const [sort, setSort] = useState("newest");
  const [pageSelection, setPageSelection] = useState({ key, page: 1 });
  const currentPage = pageSelection.key === key ? pageSelection.page : 1;
  const setCurrentPage = (page: number) => setPageSelection({ key, page });

  // Đồng bộ searchInput lên URL (debounce, không phá bộ gõ tiếng Việt IME)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (isComposingRef.current) return;
      const trimmed = searchInput.trim();
      if (trimmed === lastSyncedSearch) return;

      setLastSyncedSearch(trimmed);
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (trimmed) {
            params.set("search", trimmed);
          } else {
            params.delete("search");
          }
          return params;
        },
        { replace: true }
      );
    }, 220);

    return () => window.clearTimeout(timer);
  }, [searchInput, lastSyncedSearch, setSearchParams]);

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
      .then((allCategories) => {
        const sortedCategories = [...allCategories].sort(
          (a, b) => a.ma_dm - b.ma_dm
        );
        setCategories(sortedCategories);
        setCategoryNames(
          new Map(allCategories.map(({ ma_dm, ten_dm }) => [ma_dm, ten_dm]))
        );
      })
      .catch(() => {
        setCategories([]);
        setCategoryNames(new Map());
      });
  }, []);

  // Lọc và sắp xếp sản phẩm
  const filteredProducts = useMemo(() => {
    let result = [...products];

    // Tìm kiếm thông minh: hỗ trợ cả có dấu & không dấu, ưu tiên khớp đầu từ
    const rawQuery = searchInput.trim();
    if (rawQuery) {
      const accentSensitive = hasVietnameseDiacritics(rawQuery);
      const queryTokensAccented = splitWords(rawQuery);
      const queryTokensPlain = splitWords(normalizeVietnamese(rawQuery));

      const matchProduct = (product: Product, strictPrefix: boolean) => {
        const catName =
          product.ma_dm != null ? categoryNames?.get(product.ma_dm) || "" : "";
        const targetRaw = `${product.ten_sp} ${catName}`;
        const targetPlain = normalizeVietnamese(targetRaw);

        if (strictPrefix) {
          const wordsAccented = splitWords(targetRaw);
          const wordsPlain = splitWords(targetPlain);

          if (accentSensitive) {
            return queryTokensAccented.every((token) =>
              wordsAccented.some((w) => w.startsWith(token))
            );
          }
          return queryTokensPlain.every((token) =>
            wordsPlain.some((w) => w.startsWith(token))
          );
        }

        const fullTargetPlain = normalizeVietnamese(
          `${product.ten_sp} ${catName} ${product.mo_ta || ""}`
        );
        return queryTokensPlain.every((token) => fullTargetPlain.includes(token));
      };

      const prefixMatches = result.filter((p) => matchProduct(p, true));
      result =
        prefixMatches.length > 0
          ? prefixMatches
          : result.filter((p) => matchProduct(p, false));
    }

    // Lọc theo giá
    if (maxPrice === "300") {
      result = result.filter((product) => getProductPrice(product) < 300000);
    } else if (maxPrice === "700") {
      result = result.filter(
        (product) =>
          getProductPrice(product) >= 300000 &&
          getProductPrice(product) <= 700000
      );
    } else if (maxPrice === "above700") {
      result = result.filter((product) => getProductPrice(product) > 700000);
    }

    // Lọc theo danh mục
    if (selectedCategory) {
      result = result.filter(
        (product) => Number(product.ma_dm) === selectedCategory.ma_dm
      );
    } else if (legacyCategory) {
      const categoryPattern = new RegExp(
        `\\b${normalizeVietnamese(legacyCategory.name)}\\b`
      );
      result = result.filter((product) => {
        const categoryName =
          product.ma_dm == null
            ? undefined
            : categoryNames?.get(product.ma_dm);
        return categoryPattern.test(
          normalizeVietnamese(categoryName ?? product.ten_sp)
        );
      });
    } else if (categoryParam && /^\d+$/.test(categoryParam)) {
      const targetCategoryId = Number(categoryParam);
      result = result.filter(
        (product) => Number(product.ma_dm) === targetCategoryId
      );
    }

    // Sắp xếp
    if (sort === "price-asc") {
      result.sort((a, b) => getProductPrice(a) - getProductPrice(b));
    } else if (sort === "price-desc") {
      result.sort((a, b) => getProductPrice(b) - getProductPrice(a));
    } else if (sort === "popular") {
      result.sort((a, b) => b.luot_ban - a.luot_ban);
    } else {
      result.sort((a, b) => b.ma_sp - a.ma_sp);
    }

    return result;
  }, [
    products,
    searchInput,
    selectedCategory,
    legacyCategory,
    categoryParam,
    categoryNames,
    maxPrice,
    sort,
  ]);

  const loadingResults =
    loading || Boolean(categoryParam && !categoryNames && !error);

  // Tính toán phân trang
  const totalPages = Math.ceil(filteredProducts.length / PRODUCTS_PER_PAGE);
  const safeCurrentPage = totalPages > 0 ? Math.min(currentPage, totalPages) : 1;
  const startIndex = (safeCurrentPage - 1) * PRODUCTS_PER_PAGE;
  const currentProducts = filteredProducts.slice(
    startIndex,
    startIndex + PRODUCTS_PER_PAGE
  );

  const handleClearSearch = () => {
    setSearchInput("");
    setLastSyncedSearch("");
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.delete("search");
        return params;
      },
      { replace: true }
    );
    setCurrentPage(1);
  };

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
            <h2>
              {selectedCategory?.ten_dm ??
                legacyCategory?.name ??
                "Tất cả sản phẩm"}
            </h2>
            {!loadingResults && !error && <p>{filteredProducts.length} sản phẩm</p>}
          </div>
        </div>

        <div className="products-toolbar">
          <div className="product-search">
            <Search size={18} />
            <input
              type="text"
              value={searchInput}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={(event) => {
                isComposingRef.current = false;
                setSearchInput(event.currentTarget.value);
              }}
              onChange={(event) => {
                setSearchInput(event.target.value);
                setCurrentPage(1);
              }}
              placeholder="Tìm theo tên sản phẩm (VD: áo khoác, váy)..."
              aria-label="Tìm kiếm sản phẩm"
            />
            {searchInput && (
              <button
                type="button"
                className="product-search-clear"
                onClick={handleClearSearch}
                aria-label="Xóa từ khóa tìm kiếm"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="product-filters">
            <SlidersHorizontal size={17} />

            <select
              aria-label="Danh mục"
              value={selectedCategory ? String(selectedCategory.ma_dm) : "all"}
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
                setCurrentPage(1);
              }}
            >
              <option value="all">Tất cả danh mục</option>
              {categories.map((cat) => (
                <option key={cat.ma_dm} value={String(cat.ma_dm)}>
                  {cat.ten_dm}
                </option>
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
              <option value="above700">Trên 700.000đ</option>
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
          <div className="products-message">Đang tải sản phẩm...</div>
        )}

        {!loadingResults && error && (
          <div className="products-message error-message">{error}</div>
        )}

        {!loadingResults && !error && filteredProducts.length === 0 && (
          <div className="products-message">
            {searchInput.trim()
              ? `Không tìm thấy sản phẩm phù hợp với "${searchInput}".`
              : "Chưa có sản phẩm nào trong danh mục này."}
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
                      <strong>{formatPrice(getProductPrice(product))}</strong>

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
                  disabled={safeCurrentPage === 1}
                  onClick={() => setCurrentPage(safeCurrentPage - 1)}
                >
                  ‹
                </button>

                {Array.from({ length: totalPages }, (_, index) => (
                  <button
                    type="button"
                    key={index + 1}
                    className={safeCurrentPage === index + 1 ? "active" : ""}
                    onClick={() => setCurrentPage(index + 1)}
                  >
                    {index + 1}
                  </button>
                ))}

                <button
                  type="button"
                  disabled={safeCurrentPage === totalPages}
                  onClick={() => setCurrentPage(safeCurrentPage + 1)}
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

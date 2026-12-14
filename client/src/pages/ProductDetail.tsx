/**
 * [File]: ProductDetail.tsx
 * [Khu vực]: Trang Khách hàng
 * [Mô tả]: Trang chi tiết sản phẩm: chọn Màu×Size, zoom ảnh 2.6×, bảng size, thêm giỏ và nút Thử đồ ảo (ẩn phụ kiện)
 * [Hàm / Thành phần chính]: DEFAULT_CARE_INSTRUCTIONS, formatRange, hasMin, hasMax, formatMeasure, ZOOM_FACTOR, ZOOM_PREVIEW_WIDTH, ZOOM_PREVIEW_HEIGHT
 */
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from "lucide-react";

import {
  getProductById,
  getProductImage,
  resolveProductImageUrl,
  formatPrice,
} from "../services/productService";

import type {
  Product,
  ProductSizeGuide,
  ProductVariant,
} from "../types/product";

import { useCart } from "../contexts/useCart";
import VirtualTryOnModal from "../components/tryon/VirtualTryOnModal";

const DEFAULT_CARE_INSTRUCTIONS =
  "• Giặt tay nhẹ nhàng với nước lạnh dưới 30°C hoặc giặt máy chế độ nhẹ trong túi giặt.\n• Không sử dụng chất tẩy mạnh để bảo vệ màu sắc và chất liệu vải.\n• Phơi nơi thoáng mát, tránh ánh nắng trực tiếp và ủi ở nhiệt độ thấp.";

const STANDARD_SIZE_PRESETS: Record<
  string,
  Omit<ProductSizeGuide, "ma_size" | "ten_size">
> = {
  XS: {
    chieu_cao_min: 148,
    chieu_cao_max: 155,
    can_nang_min: 38,
    can_nang_max: 44,
    vong_nguc: 80,
    vong_eo: 62,
    ghi_chu: "Phom nhỏ gọn",
  },
  S: {
    chieu_cao_min: 152,
    chieu_cao_max: 160,
    can_nang_min: 44,
    can_nang_max: 50,
    vong_nguc: 84,
    vong_eo: 66,
    ghi_chu: "Phom chuẩn",
  },
  M: {
    chieu_cao_min: 156,
    chieu_cao_max: 165,
    can_nang_min: 50,
    can_nang_max: 56,
    vong_nguc: 88,
    vong_eo: 70,
    ghi_chu: "Phom chuẩn",
  },
  L: {
    chieu_cao_min: 160,
    chieu_cao_max: 168,
    can_nang_min: 56,
    can_nang_max: 62,
    vong_nguc: 92,
    vong_eo: 74,
    ghi_chu: "Thoải mái",
  },
  XL: {
    chieu_cao_min: 163,
    chieu_cao_max: 172,
    can_nang_min: 62,
    can_nang_max: 68,
    vong_nguc: 96,
    vong_eo: 78,
    ghi_chu: "Phom rộng thoải mái",
  },
  "35": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 22.0 - 22.5 cm" },
  "36": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 22.5 - 23.0 cm" },
  "37": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 23.0 - 23.5 cm" },
  "38": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 23.5 - 24.0 cm" },
  "39": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 24.0 - 24.5 cm" },
  "40": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 24.5 - 25.0 cm" },
  "41": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 25.0 - 25.5 cm" },
  "42": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 25.5 - 26.0 cm" },
  "43": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Dài bàn chân 26.0 - 26.5 cm" },
  FREESIZE: { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Vòng đầu 54 - 58 cm (có dây tăng giảm)" },
  "54-56CM": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Vòng đầu 54 - 56 cm" },
  "56-58CM": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Vòng đầu 56 - 58 cm" },
  "58-60CM": { chieu_cao_min: null, chieu_cao_max: null, can_nang_min: null, can_nang_max: null, vong_nguc: null, vong_eo: null, ghi_chu: "Vòng đầu 58 - 60 cm" },
};

const formatRange = (
  min: number | string | null | undefined,
  max: number | string | null | undefined
) => {
  const hasMin = min !== null && min !== undefined && String(min).trim() !== "";
  const hasMax = max !== null && max !== undefined && String(max).trim() !== "";
  if (hasMin && hasMax) return `${min} - ${max}`;
  if (hasMin) return `Từ ${min}`;
  if (hasMax) return `Đến ${max}`;
  return "—";
};

const formatMeasure = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || String(value).trim() === "") {
    return "—";
  }
  return String(value);
};

const ZOOM_FACTOR = 2.6;
const ZOOM_PREVIEW_WIDTH = 440;
const ZOOM_PREVIEW_HEIGHT = 500;

interface ZoomState {
  imgWidth: number;
  imgHeight: number;
  lensWidth: number;
  lensHeight: number;
  lensLeft: number;
  lensTop: number;
}

const ProductDetail = () => {
  const { id } = useParams();
  const { addToCart } = useCart();

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selection, setSelection] = useState<{
    productId: number | null;
    sizeId: number | null;
    colorId: number | null;
  }>({ productId: null, sizeId: null, colorId: null });
  const [message, setMessage] = useState("");
  const [tryOnOpen, setTryOnOpen] = useState(false);
  const [imageSelection, setImageSelection] = useState<{
    productId: number | null;
    index: number;
  }>({ productId: null, index: 0 });
  const [isZooming, setIsZooming] = useState(false);
  const lensRef = useRef<HTMLDivElement>(null);
  const previewImgRef = useRef<HTMLImageElement>(null);
  const zoomRafRef = useRef<number | null>(null);
  const latestZoomRef = useRef<ZoomState | null>(null);

  const productId = Number(id);
  const selectedSizeId =
    selection.productId === productId ? selection.sizeId : null;
  const selectedColorId =
    selection.productId === productId ? selection.colorId : null;

  const isValidId =
    id !== undefined &&
    Number.isInteger(productId) &&
    productId > 0;

  useEffect(() => {
    if (!isValidId) return;

    let isMounted = true;

    const loadProduct = async () => {
      try {
        const data = await getProductById(productId);

        if (isMounted) {
          setProduct(data);
          setError("");
        }
      } catch {
        if (isMounted) {
          setError("Không thể tải thông tin sản phẩm.");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadProduct();

    return () => {
      isMounted = false;
    };
  }, [productId, isValidId]);

  const applyZoomStyles = (state: ZoomState) => {
    if (lensRef.current) {
      lensRef.current.style.width = `${state.lensWidth}px`;
      lensRef.current.style.height = `${state.lensHeight}px`;
      lensRef.current.style.transform = `translate3d(${state.lensLeft}px, ${state.lensTop}px, 0)`;
    }
    if (previewImgRef.current) {
      previewImgRef.current.style.width = `${state.imgWidth * ZOOM_FACTOR}px`;
      previewImgRef.current.style.height = `${state.imgHeight * ZOOM_FACTOR}px`;
      previewImgRef.current.style.transform = `translate3d(${-state.lensLeft * ZOOM_FACTOR}px, ${-state.lensTop * ZOOM_FACTOR}px, 0)`;
    }
  };

  useEffect(() => {
    if (isZooming && latestZoomRef.current) {
      applyZoomStyles(latestZoomRef.current);
    }
  }, [isZooming]);

  useEffect(() => {
    return () => {
      if (zoomRafRef.current !== null) {
        cancelAnimationFrame(zoomRafRef.current);
      }
    };
  }, []);

  if (!isValidId) {
    return (
      <div className="product-detail-error">
        Mã sản phẩm không hợp lệ.
      </div>
    );
  }

  if (loading) {
    return <div className="products-message">Đang tải sản phẩm...</div>;
  }

  if (error || !product) {
    return (
      <div className="products-message error-message">
        {error || "Không tìm thấy sản phẩm."}
        <p>
          <Link to="/products">Quay lại danh sách sản phẩm</Link>
        </p>
      </div>
    );
  }

  const variants = product.variants ?? [];


  const sizes = Array.from(
    new Map(
      variants.map((variant) => [variant.ma_size, variant])
    ).values()
  );

  const availableVariants = variants.filter(
    (variant) => variant.so_luong_ton > 0
  );

 
  let selectedVariant: ProductVariant | undefined;

  if (selectedSizeId !== null && selectedColorId !== null) {
    selectedVariant = variants.find(
      (variant) =>
        variant.ma_size === selectedSizeId &&
        variant.ma_mau === selectedColorId
    );
  }

  
  if (!selectedVariant) {
    selectedVariant = availableVariants[0];
  }

  
  const currentSizeId = selectedVariant?.ma_size ?? null;

  const colors = variants.filter(
    (variant, index, self) =>
      variant.ma_size === currentSizeId &&
      self.findIndex(
        (item) =>
          item.ma_mau === variant.ma_mau &&
          item.ma_size === variant.ma_size
      ) === index
  );

  const price = Number(
    selectedVariant?.gia_rieng ??
    product.gia_khuyen_mai ??
    product.gia
  );

  const handleSelectSize = (sizeId: number) => {
    const variantsOfSize = variants.filter(
      (variant) => variant.ma_size === sizeId
    );

    const currentColorVariant = variantsOfSize.find(
      (variant) =>
        variant.ma_mau === selectedVariant?.ma_mau &&
        variant.so_luong_ton > 0
    );

    const firstAvailable = variantsOfSize.find(
      (variant) => variant.so_luong_ton > 0
    );

    const nextVariant = currentColorVariant ?? firstAvailable ?? variantsOfSize[0];

    setSelection({
      productId,
      sizeId,
      colorId: nextVariant?.ma_mau ?? null,
    });
    setMessage("");
  };

  const handleSelectColor = (colorId: number) => {
    const targetSizeId = selectedSizeId ?? currentSizeId;
    setSelection({
      productId,
      sizeId: targetSizeId,
      colorId,
    });
    setMessage("");
  };

  const handleAddToCart = () => {
    if (!selectedVariant) {
      setMessage("Sản phẩm hiện không có biến thể còn hàng.");
      return;
    }

    if (selectedVariant.so_luong_ton <= 0) {
      setMessage("Biến thể này đã hết hàng.");
      return;
    }

    addToCart(product, selectedVariant);
    setMessage("Đã thêm sản phẩm vào giỏ hàng.");
  };

  const galleryImages = Array.from(
    new Set(
      (product.images && product.images.length > 0
        ? product.images.map((item) => resolveProductImageUrl(item.url_anh))
        : [getProductImage(product)]
      ).filter(Boolean)
    )
  );

  const activeImageIndex =
    imageSelection.productId === productId &&
    imageSelection.index >= 0 &&
    imageSelection.index < galleryImages.length
      ? imageSelection.index
      : 0;
  const activeImageUrl =
    galleryImages[activeImageIndex] || getProductImage(product);

  const primaryImageObj =
    product.images?.find((item) => Number(item.la_anh_chinh) === 1) ||
    product.images?.[0];
  const primaryImageUrl = primaryImageObj
    ? resolveProductImageUrl(primaryImageObj.url_anh)
    : getProductImage(product);

  const handleSelectImage = (index: number) => {
    setImageSelection({ productId, index });
  };

  const handlePrevImage = () => {
    const prevIndex =
      (activeImageIndex - 1 + galleryImages.length) % galleryImages.length;
    setImageSelection({ productId, index: prevIndex });
    setIsZooming(false);
  };

  const handleNextImage = () => {
    const nextIndex = (activeImageIndex + 1) % galleryImages.length;
    setImageSelection({ productId, index: nextIndex });
    setIsZooming(false);
  };

  const handleImageMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (
      typeof window === "undefined" ||
      window.innerWidth < 1024 ||
      !window.matchMedia("(hover: hover) and (pointer: fine)").matches
    ) {
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const imgWidth = rect.width;
    const imgHeight = rect.height;
    if (imgWidth <= 0 || imgHeight <= 0) return;

    const lensWidth = Math.min(ZOOM_PREVIEW_WIDTH / ZOOM_FACTOR, imgWidth * 0.65);
    const lensHeight = Math.min(
      ZOOM_PREVIEW_HEIGHT / ZOOM_FACTOR,
      imgHeight * 0.65
    );

    const cursorX = event.clientX - rect.left;
    const cursorY = event.clientY - rect.top;

    const lensLeft = Math.max(
      0,
      Math.min(cursorX - lensWidth / 2, imgWidth - lensWidth)
    );
    const lensTop = Math.max(
      0,
      Math.min(cursorY - lensHeight / 2, imgHeight - lensHeight)
    );

    latestZoomRef.current = {
      imgWidth,
      imgHeight,
      lensWidth,
      lensHeight,
      lensLeft,
      lensTop,
    };

    if (!isZooming) {
      setIsZooming(true);
    }

    if (zoomRafRef.current !== null) {
      cancelAnimationFrame(zoomRafRef.current);
    }
    zoomRafRef.current = requestAnimationFrame(() => {
      if (latestZoomRef.current) {
        applyZoomStyles(latestZoomRef.current);
      }
      zoomRafRef.current = null;
    });
  };

  const handleImageMouseLeave = () => {
    if (zoomRafRef.current !== null) {
      cancelAnimationFrame(zoomRafRef.current);
      zoomRafRef.current = null;
    }
    latestZoomRef.current = null;
    setIsZooming(false);
  };

  return (
    <div className="product-detail-page container">
      <Link to="/products" className="back-link">
        <ArrowLeft size={17} />
        Quay lại sản phẩm
      </Link>

      <div className="product-detail">
        <div
          className={`detail-gallery ${
            galleryImages.length > 1 ? "has-thumbs" : ""
          }`}
        >
          <div
            className={`detail-image ${isZooming ? "is-zooming" : ""}`}
            onMouseMove={handleImageMouseMove}
            onMouseLeave={handleImageMouseLeave}
          >
            <img src={activeImageUrl} alt={product.ten_sp} draggable={false} />

            {isZooming && (
              <div
                ref={lensRef}
                className="detail-zoom-lens"
                aria-hidden="true"
              />
            )}

            {galleryImages.length > 1 && (
              <>
                <button
                  type="button"
                  className="detail-gallery-nav prev"
                  onMouseEnter={handleImageMouseLeave}
                  onMouseMove={(event) => event.stopPropagation()}
                  onClick={handlePrevImage}
                  aria-label="Ảnh trước"
                >
                  <ChevronLeft size={20} />
                </button>

                <button
                  type="button"
                  className="detail-gallery-nav next"
                  onMouseEnter={handleImageMouseLeave}
                  onMouseMove={(event) => event.stopPropagation()}
                  onClick={handleNextImage}
                  aria-label="Ảnh tiếp theo"
                >
                  <ChevronRight size={20} />
                </button>

                <span className="detail-gallery-counter">
                  {activeImageIndex + 1} / {galleryImages.length}
                </span>
              </>
            )}
          </div>

          {isZooming && (
            <div
              className="detail-zoom-preview"
              aria-hidden="true"
              style={{
                width: `${ZOOM_PREVIEW_WIDTH}px`,
                height: `${ZOOM_PREVIEW_HEIGHT}px`,
              }}
            >
              <img
                ref={previewImgRef}
                src={activeImageUrl}
                alt=""
                draggable={false}
              />
            </div>
          )}

          {galleryImages.length > 1 && (
            <div
              className="detail-thumbnails"
              aria-label="Danh sách hình ảnh sản phẩm"
            >
              {galleryImages.map((imgUrl, index) => (
                <button
                  type="button"
                  key={imgUrl}
                  className={`detail-thumb-btn ${
                    index === activeImageIndex ? "active" : ""
                  }`}
                  onClick={() => handleSelectImage(index)}
                  aria-label={`Xem ảnh ${index + 1}`}
                  aria-pressed={index === activeImageIndex}
                >
                  <img
                    src={imgUrl}
                    alt={`${product.ten_sp} - ảnh ${index + 1}`}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="detail-content">
          <span className="section-eyebrow">BỘ SƯU TẬP EVA</span>

          <h1>{product.ten_sp}</h1>

          <div className="detail-price">
            <strong>{formatPrice(price)}</strong>

            {product.gia_khuyen_mai !== null &&
              product.gia_khuyen_mai !== undefined && (
                <del>{formatPrice(product.gia)}</del>
              )}
          </div>

          <div className="detail-divider" />

          <h3>Mô tả sản phẩm</h3>

          <p className="detail-description">
            {product.mo_ta ||
              "Thông tin mô tả sản phẩm đang được cập nhật."}
          </p>

          {variants.length > 0 ? (
            <>
              <div className="variant-section">
                <h3>Kích thước</h3>

                <div className="variant-options">
                  {sizes.map((variant) => {
                    const isAvailable = availableVariants.some(
                      (item) => item.ma_size === variant.ma_size
                    );

                    return (
                      <button
                        key={variant.ma_size}
                        type="button"
                        className={`variant-size ${
                          selectedVariant?.ma_size === variant.ma_size
                            ? "active"
                            : ""
                        }`}
                        disabled={!isAvailable}
                        onClick={() =>
                          handleSelectSize(variant.ma_size)
                        }
                      >
                        {variant.ten_size}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="variant-section">
                <h3>Màu sắc</h3>

                <div className="variant-colors">
                  {colors.map((variant) => {
                    const isAvailable = variant.so_luong_ton > 0;

                    return (
                      <button
                        key={variant.ma_mau}
                        type="button"
                        title={variant.ten_mau}
                        aria-label={variant.ten_mau}
                        className={`variant-color ${
                          selectedVariant?.ma_mau === variant.ma_mau
                            ? "active"
                            : ""
                        } ${!isAvailable ? "unavailable" : ""}`}
                        disabled={!isAvailable}
                        onClick={() =>
                          handleSelectColor(variant.ma_mau)
                        }
                      >
                        <span
                          style={{
                            backgroundColor: variant.ma_hex || "#eeeeee",
                          }}
                        />
                      </button>
                    );
                  })}
                </div>

                {selectedVariant && (
                  <p className="selected-color-name">
                    {selectedVariant.ten_mau}
                  </p>
                )}
              </div>
            </>
          ) : (
            <p className="variant-warning">
              Sản phẩm chưa có thông tin kích thước và màu sắc.
            </p>
          )}

          {(() => {
            const dbSizeGuides = product.sizeGuides ?? [];
            const fallbackSizeGuides: ProductSizeGuide[] =
              dbSizeGuides.length > 0
                ? dbSizeGuides
                : sizes
                    .map((s) => {
                      const preset =
                        STANDARD_SIZE_PRESETS[s.ten_size.trim().toUpperCase()];
                      if (!preset) return null;
                      return {
                        ma_size: s.ma_size,
                        ten_size: s.ten_size,
                        ...preset,
                      };
                    })
                    .filter((item): item is ProductSizeGuide => item !== null);
            const isFallbackSizeGuide = dbSizeGuides.length === 0;
            const hasBodySpecs = fallbackSizeGuides.some(
              (row) =>
                row.chieu_cao_min != null ||
                row.chieu_cao_max != null ||
                row.can_nang_min != null ||
                row.can_nang_max != null ||
                row.vong_nguc != null ||
                row.vong_eo != null
            );
            const careText =
              product.huong_dan_bao_quan?.trim() || DEFAULT_CARE_INSTRUCTIONS;

            return (
              <div className="detail-accordions">
                <details className="detail-accordion" open>
                  <summary className="detail-accordion-trigger">
                    <span className="detail-accordion-title">
                      <ShieldCheck size={16} />
                      Hướng dẫn bảo quản
                    </span>
                    <ChevronDown size={16} className="detail-accordion-chevron" />
                  </summary>
                  <div className="detail-accordion-body">
                    <p className="detail-care-text">{careText}</p>
                  </div>
                </details>

                <details className="detail-accordion" open>
                  <summary className="detail-accordion-trigger">
                    <span className="detail-accordion-title">
                      <Ruler size={16} />
                      Chi tiết bảng size
                    </span>
                    <ChevronDown size={16} className="detail-accordion-chevron" />
                  </summary>
                  <div className="detail-accordion-body">
                    {fallbackSizeGuides.length > 0 ? (
                      <>
                        <div className="detail-size-table-wrap">
                          <table className="detail-size-table">
                            <thead>
                              {hasBodySpecs ? (
                                <tr>
                                  <th>Size</th>
                                  <th>Chiều cao (cm)</th>
                                  <th>Cân nặng (kg)</th>
                                  <th>Ngực (cm)</th>
                                  <th>Eo (cm)</th>
                                </tr>
                              ) : (
                                <tr>
                                  <th>Size</th>
                                  <th>Thông số / Ghi chú</th>
                                </tr>
                              )}
                            </thead>
                            <tbody>
                              {fallbackSizeGuides.map((row) => {
                                const isActiveRow =
                                  selectedVariant?.ma_size === row.ma_size;
                                return hasBodySpecs ? (
                                  <tr
                                    key={`${row.ma_size}-${row.ten_size}`}
                                    className={isActiveRow ? "active-size-row" : ""}
                                  >
                                    <td>
                                      <strong>{row.ten_size}</strong>
                                    </td>
                                    <td>
                                      {formatRange(
                                        row.chieu_cao_min,
                                        row.chieu_cao_max
                                      )}
                                    </td>
                                    <td>
                                      {formatRange(
                                        row.can_nang_min,
                                        row.can_nang_max
                                      )}
                                    </td>
                                    <td>{formatMeasure(row.vong_nguc)}</td>
                                    <td>{formatMeasure(row.vong_eo)}</td>
                                  </tr>
                                ) : (
                                  <tr
                                    key={`${row.ma_size}-${row.ten_size}`}
                                    className={isActiveRow ? "active-size-row" : ""}
                                  >
                                    <td>
                                      <strong>{row.ten_size}</strong>
                                    </td>
                                    <td>{row.ghi_chu || "—"}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        <p className="detail-size-note">
                          {isFallbackSizeGuide
                            ? "Thông số tham khảo chuẩn EVA (sai số ±1–2cm tùy chất liệu vải)."
                            : "Thông số đo thực tế theo thiết kế sản phẩm (sai số ±1–2cm)."}
                        </p>
                      </>
                    ) : (
                      <p className="detail-care-text">
                        Sản phẩm Freesize hoặc bảng thông số size đang được cập nhật.
                      </p>
                    )}
                  </div>
                </details>
              </div>
            );
          })()}

          <div className="detail-information">
            <p>
              <span>Trạng thái</span>
              <strong>
                {product.trang_thai === "OUT_OF_STOCK"
                  ? "Hết hàng"
                  : product.trang_thai === "ON_SALE"
                    ? "Đang khuyến mãi"
                    : product.trang_thai === "NEW"
                      ? "Sản phẩm mới"
                      : "Đang kinh doanh"}
              </strong>
            </p>

            <p>
              <span>Lượt bán</span>
              <strong>{product.luot_ban}</strong>
            </p>
          </div>

          <button
            className="detail-cart-button"
            disabled={
              !selectedVariant ||
              selectedVariant.so_luong_ton <= 0
            }
            onClick={handleAddToCart}
          >
            <ShoppingBag size={19} />
            {!selectedVariant || selectedVariant.so_luong_ton <= 0
              ? "TẠM HẾT HÀNG"
              : "THÊM VÀO GIỎ HÀNG"}
          </button>

          {!(/phụ kiện|phu kien/i.test(product.ten_dm || "") ||
            Number(product.ma_dm) === 4 ||
            /\b(mũ|nón|dép|giày|túi|ví|thắt lưng|khăn|kính)\b/i.test(
              product.ten_sp || ""
            )) && (
            <button
              type="button"
              className="tryon-trigger-btn"
              onClick={() => setTryOnOpen(true)}
            >
              <Sparkles size={18} />
              THỬ ĐỒ ẢO BẰNG AI
            </button>
          )}

          {message && (
            <p className="variant-message">{message}</p>
          )}

          <p className="detail-note">
            Hình ảnh và thông tin sản phẩm sẽ được cập nhật theo dữ liệu cửa hàng.
          </p>
        </div>
      </div>

      <VirtualTryOnModal
        isOpen={tryOnOpen}
        onClose={() => setTryOnOpen(false)}
        productId={product.ma_sp}
        productName={product.ten_sp}
        garmentImageUrl={primaryImageUrl}
      />
    </div>
  );
};

export default ProductDetail;
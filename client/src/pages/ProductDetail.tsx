import ProductSizeDetails from "../components/product/ProductSizeDetails";
import { useCallback, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Minus, Plus, ShoppingBag, Sparkles } from "lucide-react";

import {
  getProductById,
  getProductPrice,
  formatPrice,
  getProductImage,
  resolveProductImageUrl,
} from "../services/productService";

import type { ProductVariant } from "../types/product";

import { useCart } from "../contexts/useCart";
import { useAuth } from "../contexts/useAuth";
import ProductGallery from "../components/product/ProductGallery";
import ProductDetailSkeleton from "../components/product/ProductDetailSkeleton";
import ProductLoadError from "../components/product/ProductLoadError";
import { useProductQuery } from "../hooks/useProductQuery";
import { useFlashSale } from "../hooks/useFlashSale";
import VirtualTryOnModal from "../components/tryon/VirtualTryOnModal";
import { tryOnVisible } from "../services/tryOnService";
import "../styles/product-detail-quantity.css";

const ProductDetail = () => {
  const { id } = useParams();
  const productId = Number(id);

  if (!Number.isSafeInteger(productId) || productId <= 0) {
    return (
      <div className="product-detail-error">
        Mã sản phẩm không hợp lệ.
      </div>
    );
  }

  return <ProductDetailContent key={productId} productId={productId} />;
};

function ProductDetailContent({ productId }: { productId: number }) {
  const { addToCart } = useCart();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { priceVersion } = useFlashSale();

  const loadProduct = useCallback((signal: AbortSignal) => getProductById(productId, signal), [productId]);
  const { data: product, loading, error, retry } = useProductQuery(loadProduct, "Không thể tải thông tin sản phẩm.", priceVersion);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<number | null>(null);
  const [requestedQuantity, setRequestedQuantity] = useState(1);
  const [message, setMessage] = useState("");

  if (loading) {
    return <ProductDetailSkeleton />;
  }

  if (error || !product) {
    return (
      <ProductLoadError message={error || "Không tìm thấy sản phẩm."} onRetry={retry}>
        <Link to="/products">Quay lại danh sách sản phẩm</Link>
      </ProductLoadError>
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

  const selectedVariant = variants.find((variant) => variant.ma_bien_the === selectedVariantId)
    ?? availableVariants[0];
  const currentSizeId = selectedVariant?.ma_size ?? null;
  const stock = selectedVariant?.so_luong_ton ?? 0;
  const quantityLimit = Math.max(1, stock);
  const quantity = Math.min(requestedQuantity, quantityLimit);

  const colors = variants.filter(
    (variant, index, self) =>
      variant.ma_size === currentSizeId &&
      self.findIndex(
        (item) =>
          item.ma_mau === variant.ma_mau &&
          item.ma_size === variant.ma_size
      ) === index
  );

  const price = getProductPrice(product, selectedVariant);
  const showsPromotion = selectedVariant?.gia_rieng == null && product.gia_khuyen_mai != null;
  const canTryOn = tryOnVisible && user?.vai_tro === "CUSTOMER";
  const selectedImage = product.images?.find(image => image.ma_anh === selectedImageId)
    ?? product.images?.find(image => Number(image.la_anh_chinh) === 1) ?? product.images?.[0];
  const modalImage = product.images?.find(image => String(image.ma_anh) === searchParams.get("tryOnImage")) ?? selectedImage;
  const setTryOnOpen = (open: boolean) => setSearchParams(current => {
    const next = new URLSearchParams(current);
    if (open) {
      next.set("tryOn", "1");
      if (selectedImage) next.set("tryOnImage", String(selectedImage.ma_anh));
    } else { next.delete("tryOn"); next.delete("tryOnImage"); }
    return next;
  }, { replace: true, preventScrollReset: true });

  const handleSelectVariant = (variant: ProductVariant) => {
    setSelectedVariantId(variant.ma_bien_the);
    setRequestedQuantity((current) => Math.min(current, Math.max(1, variant.so_luong_ton)));
    setMessage("");
  };

  const handleSelectSize = (sizeId: number) => {
    const variantsOfSize = availableVariants.filter((variant) => variant.ma_size === sizeId);
    const nextVariant = variantsOfSize.find((variant) => variant.ma_mau === selectedVariant?.ma_mau)
      ?? variantsOfSize[0];
    if (nextVariant) handleSelectVariant(nextVariant);
  };

  const changeQuantity = (step: number) => {
    setRequestedQuantity((current) =>
      Math.min(quantityLimit, Math.max(1, Math.min(current, quantityLimit) + step))
    );
    setMessage("");
  };

  const handleAddToCart = () => {
    if (!selectedVariant || stock <= 0) return;

    const result = addToCart(product, selectedVariant, quantity);
    setMessage(result.success
      ? `Đã thêm ${result.quantity} sản phẩm vào giỏ hàng.`
      : result.message);
  };

  return (
    <div className="product-detail-page container">
      <Link to="/products" className="back-link">
        <ArrowLeft size={17} />
        Quay lại sản phẩm
      </Link>

      <div className="product-detail">
        <ProductGallery product={product} selectedId={selectedImageId} onSelect={setSelectedImageId} />

        <div className="detail-content">
          <span className="section-eyebrow">BỘ SƯU TẬP EVA</span>

          <h1>{product.ten_sp}</h1>

          <div className="detail-price">
            <strong>{formatPrice(price)}</strong>

            {showsPromotion && (
              <del>{formatPrice(product.gia)}</del>
            )}
          </div>
          {showsPromotion && product.sale_campaign && <p className="section-eyebrow">FLASH SALE</p>}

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
                        onClick={() => handleSelectVariant(variant)}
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

              <div className="variant-stock">
                <span>Tình trạng kho</span>
                <strong>
                  {stock > 0 ? `Còn ${stock} sản phẩm` : "Hết hàng"}
                </strong>
              </div>
            </>
          ) : (
            <p className="variant-warning">
              Sản phẩm chưa có thông tin kích thước và màu sắc.
            </p>
          )}

          <ProductSizeDetails product={product} selectedSizeId={currentSizeId} />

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

          <div className="detail-quantity" role="group" aria-label="Số lượng sản phẩm">
            <span className="detail-quantity-label">Số lượng</span>
            <div className="detail-quantity-stepper">
              <button
                type="button"
                aria-label="Giảm số lượng"
                disabled={stock <= 0 || quantity <= 1}
                onClick={() => changeQuantity(-1)}
              >
                <Minus size={16} aria-hidden="true" />
              </button>
              <output aria-label="Số lượng hiện tại">{quantity}</output>
              <button
                type="button"
                aria-label="Tăng số lượng"
                disabled={stock <= 0 || quantity >= stock}
                onClick={() => changeQuantity(1)}
              >
                <Plus size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <button
            type="button"
            className="detail-cart-button"
            disabled={stock <= 0}
            onClick={handleAddToCart}
          >
            <ShoppingBag size={19} />
            {stock <= 0 ? "TẠM HẾT HÀNG" : "THÊM VÀO GIỎ HÀNG"}
          </button>

          {canTryOn && <button type="button" className="tryon-trigger-btn" onClick={() => setTryOnOpen(true)}>
            <Sparkles size={18} aria-hidden="true" /> Thử đồ AI
          </button>}

          {message && (
            <p className="variant-message" role="status">{message}</p>
          )}

          <p className="detail-note">
            Hình ảnh và thông tin sản phẩm sẽ được cập nhật theo dữ liệu cửa hàng.
          </p>
        </div>
      </div>
      {canTryOn && user && searchParams.get("tryOn") === "1" && (
        <VirtualTryOnModal
          key={`${user.ma_tk}:${productId}`}
          ownerId={String(user.ma_tk)}
          onClose={() => setTryOnOpen(false)}
          product={{
            id: String(product.ma_sp),
            name: product.ten_sp,
            categoryName: product.ten_dm ?? undefined,
            imageId: modalImage
              ? String(modalImage.ma_anh)
              : undefined,
            imageUrl: modalImage
              ? resolveProductImageUrl(modalImage.url_anh)
              : getProductImage(product),
            variantId: selectedVariant
              ? String(selectedVariant.ma_bien_the)
              : undefined,
          }}
        />
      )}
    </div>
  );
}

export default ProductDetail;

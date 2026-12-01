import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ShoppingBag, Sparkles } from "lucide-react";

import {
  getProductById,
  getProductImage,
  formatPrice,
} from "../services/productService";

import type {
  Product,
  ProductVariant,
} from "../types/product";

import { useCart } from "../contexts/useCart";
import VirtualTryOnModal from "../components/tryon/VirtualTryOnModal";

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

  return (
    <div className="product-detail-page container">
      <Link to="/products" className="back-link">
        <ArrowLeft size={17} />
        Quay lại sản phẩm
      </Link>

      <div className="product-detail">
        <div className="detail-image">
          <img
            src={getProductImage(product)}
            alt={product.ten_sp}
          />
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

              <div className="variant-stock">
                <span>Tình trạng kho</span>
                <strong>
                  {selectedVariant
                    ? selectedVariant.so_luong_ton > 0
                      ? `Còn ${selectedVariant.so_luong_ton} sản phẩm`
                      : "Hết hàng"
                    : "Hết hàng"}
                </strong>
              </div>
            </>
          ) : (
            <p className="variant-warning">
              Sản phẩm chưa có thông tin kích thước và màu sắc.
            </p>
          )}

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

          <button
            type="button"
            className="tryon-trigger-btn"
            onClick={() => setTryOnOpen(true)}
          >
            <Sparkles size={18} />
            THỬ ĐỒ ẢO BẰNG AI
          </button>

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
        productName={product.ten_sp}
        garmentImageUrl={getProductImage(product)}
      />
    </div>
  );
};

export default ProductDetail;
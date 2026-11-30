import "../../styles/product-skeleton.css";

export default function ProductDetailSkeleton() {
  return (
    <div className="product-detail-page container product-detail-skeleton" role="status">
      <span className="product-skeleton-sr-only">Đang tải chi tiết sản phẩm…</span>
      <div aria-hidden="true">
        <span className="back-link product-skeleton-block product-detail-skeleton-back" />
        <div className="product-detail">
          <div className="product-gallery">
            <div className="detail-image product-skeleton-block" />
            <div className="product-gallery-thumbnails">
              {Array.from({ length: 4 }, (_, index) => (
                <span key={index} className="product-gallery-thumbnail product-skeleton-block" />
              ))}
            </div>
          </div>

          <div className="detail-content">
            <div className="product-skeleton-block product-detail-skeleton-eyebrow" />
            <div className="product-skeleton-block product-detail-skeleton-title" />
            <div className="product-skeleton-block product-detail-skeleton-price" />
            <div className="detail-divider" />
            <div className="product-detail-skeleton-lines">
              <div className="product-skeleton-block" />
              <div className="product-skeleton-block" />
              <div className="product-skeleton-block" />
            </div>
            <div className="product-detail-skeleton-options">
              {Array.from({ length: 3 }, (_, index) => <span key={index} className="product-skeleton-block" />)}
            </div>
            <div className="product-skeleton-block product-detail-skeleton-button" />
          </div>
        </div>
      </div>
    </div>
  );
}

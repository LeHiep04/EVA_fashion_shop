import "../../styles/product-skeleton.css";

export default function ProductCardSkeleton() {
  return (
    <div className="product-card product-card-skeleton" aria-hidden="true">
      <div className="product-image product-skeleton-block" />
      <div className="product-info">
        <div className="product-skeleton-block product-card-skeleton-name" />
        <div className="product-skeleton-block product-card-skeleton-price" />
      </div>
    </div>
  );
}

export function ProductGridSkeleton({ count, label }: { count: number; label: string }) {
  return (
    <div className="product-grid" role="status">
      <span className="product-skeleton-sr-only">{label}</span>
      {Array.from({ length: count }, (_, index) => <ProductCardSkeleton key={index} />)}
    </div>
  );
}

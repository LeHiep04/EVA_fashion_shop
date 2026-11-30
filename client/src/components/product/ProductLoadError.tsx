import type { ReactNode } from "react";

export default function ProductLoadError({ message, onRetry, children }: {
  message: string;
  onRetry: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="products-message error-message">
      <p role="alert">{message}</p>
      <button type="button" className="storefront-retry" onClick={onRetry}>Thử lại</button>
      {children}
    </div>
  );
}

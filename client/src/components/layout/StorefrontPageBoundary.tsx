import { Component, type ReactNode } from "react";

export default class StorefrontPageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="products-message error-message">
          <p role="alert">Không thể mở trang này.</p>
          <button type="button" className="storefront-retry" onClick={() => window.location.reload()}>Thử lại</button>
        </div>
      );
    }

    return this.props.children;
  }
}

import "../../styles/page-loader.css";

export default function PageLoader({ label = "Đang tải trang…" }: { label?: string }) {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <div className="page-loader-mark" aria-hidden="true">
        <span className="page-loader-ring" />
        <span className="page-loader-wordmark">EVA<span>.</span></span>
      </div>
      <p>{label}</p>
    </div>
  );
}

/**
 * [File]: TryOnHistory.tsx
 * [Khu vực]: Trang AI
 * [Mô tả]: Trang xem lại lịch sử ảnh Thử đồ ảo AI, thanh trượt so sánh Trước/Sau, tải và xóa ảnh
 * [Hàm / Thành phần chính]: TryOnHistory, loadHistory, data, handleDelete, confirmed, handleDownload, response, blob
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Download,
  ExternalLink,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

import {
  deleteTryOnHistory,
  getTryOnHistory,
  type TryOnHistoryItem,
} from "../services/tryOnService";
import { formatPrice, resolveProductImageUrl } from "../services/productService";
import "../styles/tryon-history.css";

function TryOnHistory() {
  const [items, setItems] = useState<TryOnHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<TryOnHistoryItem | null>(
    null
  );
  const [sliderPos, setSliderPos] = useState(50);

  useEffect(() => {
    let cancelled = false;

    const loadHistory = async () => {
      try {
        const data = await getTryOnHistory();
        if (!cancelled) {
          setItems(data);
          setError("");
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Không thể tải lịch sử thử đồ."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadHistory();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleDelete = async (item: TryOnHistoryItem) => {
    const confirmed = window.confirm(
      `Bạn có chắc muốn xóa ảnh thử "${item.ten_sp}" khỏi lịch sử không?`
    );
    if (!confirmed) return;

    try {
      setDeletingId(item.ma_job);
      await deleteTryOnHistory(item.ma_job);
      setItems((prev) => prev.filter((x) => x.ma_job !== item.ma_job));
      if (selectedItem?.ma_job === item.ma_job) {
        setSelectedItem(null);
      }
    } catch (err) {
      alert(
        err instanceof Error
          ? err.message
          : "Không thể xóa mục lịch sử thử đồ."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownload = async (item: TryOnHistoryItem) => {
    try {
      const response = await fetch(item.url_anh_ket_qua);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `eva-tryon-${item.ma_sp}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(item.url_anh_ket_qua, "_blank", "noopener,noreferrer");
    }
  };

  const formatDate = (date: string) =>
    new Date(date).toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

  return (
    <main className="tryon-history-page">
      <div className="tryon-history-container">
        <div className="tryon-history-breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span>/</span>
          <span>Lịch sử thử đồ</span>
        </div>

        <header className="tryon-history-heading">
          <div>
            <span>PHÒNG THỬ ĐỒ AI</span>
            <h1>
              Lịch sử thử đồ<span>.</span>
            </h1>
            <p>
              Toàn bộ những trang phục bạn đã thử bằng AI được lưu lại tại đây
              để dễ dàng xem lại, so sánh và đặt mua.
            </p>
          </div>

          {!loading && !error && (
            <div className="tryon-history-count">
              <Sparkles size={15} />
              <strong>{items.length}</strong> lần thử đồ đã lưu
            </div>
          )}
        </header>

        {loading ? (
          <div className="tryon-history-message">
            Đang tải lịch sử thử đồ...
          </div>
        ) : error ? (
          <div className="tryon-history-message error">{error}</div>
        ) : items.length === 0 ? (
          <div className="tryon-history-empty">
            <Sparkles size={42} />
            <h2>Bạn chưa có lịch sử thử đồ nào</h2>
            <p>
              Hãy mở một sản phẩm bất kỳ và bấm{" "}
              <strong>Thử đồ ảo bằng AI</strong> — kết quả sẽ tự động được lưu
              tại đây!
            </p>
            <Link to="/products" className="tryon-history-cta">
              Khám phá sản phẩm ngay
            </Link>
          </div>
        ) : (
          <div className="tryon-history-grid">
            {items.map((item) => {
              const rawGarmentThumb =
                item.url_anh_san_pham || item.anh_san_pham;
              const garmentThumb = rawGarmentThumb
                ? resolveProductImageUrl(rawGarmentThumb)
                : "";
              const displayPrice =
                item.gia_khuyen_mai !== null &&
                item.gia_khuyen_mai !== undefined
                  ? item.gia_khuyen_mai
                  : item.gia;

              return (
                <article className="tryon-history-card" key={item.ma_job}>
                  <div
                    className="tryon-history-media"
                    onClick={() => {
                      setSliderPos(50);
                      setSelectedItem(item);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        setSliderPos(50);
                        setSelectedItem(item);
                      }
                    }}
                    title="Bấm để xem lớn & so sánh Trước / Sau"
                  >
                    <img
                      src={item.url_anh_ket_qua}
                      alt={`Kết quả thử ${item.ten_sp}`}
                      className="tryon-history-result-img"
                      loading="lazy"
                    />

                    {garmentThumb && (
                      <div
                        className="tryon-history-garment-pip"
                        title="Trang phục đã thử"
                      >
                        <img src={garmentThumb} alt={item.ten_sp} />
                      </div>
                    )}

                    <span className="tryon-history-compare-badge">
                      <SlidersHorizontal size={12} />
                      So sánh
                    </span>
                  </div>

                  <div className="tryon-history-info">
                    <span className="tryon-history-date">
                      Thử lúc {formatDate(item.thoi_gian_tao)}
                    </span>

                    <Link
                      to={`/products/${item.ma_sp}`}
                      className="tryon-history-title"
                    >
                      {item.ten_sp}
                    </Link>

                    <div className="tryon-history-price">
                      <strong>{formatPrice(displayPrice)}</strong>
                      {item.gia_khuyen_mai !== null &&
                        item.gia_khuyen_mai !== undefined && (
                          <del>{formatPrice(item.gia)}</del>
                        )}
                    </div>

                    <div className="tryon-history-actions">
                      <Link
                        to={`/products/${item.ma_sp}`}
                        className="tryon-hist-btn primary"
                      >
                        <ExternalLink size={14} />
                        Xem SP
                      </Link>

                      <button
                        type="button"
                        className="tryon-hist-btn"
                        onClick={() => void handleDownload(item)}
                        title="Tải ảnh kết quả"
                      >
                        <Download size={14} />
                      </button>

                      <button
                        type="button"
                        className="tryon-hist-btn danger"
                        onClick={() => void handleDelete(item)}
                        disabled={deletingId === item.ma_job}
                        title="Xóa khỏi lịch sử"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {selectedItem && (
        <div
          className="tryon-lightbox-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="tryon-lightbox-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="tryon-lightbox-header">
              <div>
                <span>SO SÁNH TRƯỚC / SAU</span>
                <h3>{selectedItem.ten_sp}</h3>
              </div>
              <button
                type="button"
                className="tryon-lightbox-close"
                onClick={() => setSelectedItem(null)}
                aria-label="Đóng"
              >
                <X size={20} />
              </button>
            </div>

            <div className="tryon-lightbox-compare">
              <div className="tryon-lightbox-stage">
                <img
                  src={selectedItem.url_anh_nguoi}
                  alt="Ảnh trước khi thử"
                  className="tryon-lightbox-base"
                />
                <div
                  className="tryon-lightbox-after"
                  style={{ clipPath: `inset(0 0 0 ${sliderPos}%)` }}
                >
                  <img
                    src={selectedItem.url_anh_ket_qua}
                    alt="Ảnh sau khi thử AI"
                  />
                </div>
                <div
                  className="tryon-lightbox-divider"
                  style={{ left: `${sliderPos}%` }}
                />
                <span className="tryon-lightbox-tag left">Trước</span>
                <span className="tryon-lightbox-tag right">Sau (AI)</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPos}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                  aria-label="Kéo để so sánh trước và sau"
                  className="tryon-lightbox-range"
                />
              </div>
            </div>

            <div className="tryon-lightbox-footer">
              <Link
                to={`/products/${selectedItem.ma_sp}`}
                className="tryon-hist-btn primary"
                onClick={() => setSelectedItem(null)}
              >
                <ExternalLink size={15} />
                Đi tới sản phẩm để mua
              </Link>
              <button
                type="button"
                className="tryon-hist-btn"
                onClick={() => void handleDownload(selectedItem)}
              >
                <Download size={15} />
                Tải ảnh về máy
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default TryOnHistory;

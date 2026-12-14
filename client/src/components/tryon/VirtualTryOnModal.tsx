/**
 * [File]: VirtualTryOnModal.tsx
 * [Khu vực]: Component AI
 * [Mô tả]: Modal Thử đồ ảo AI: kiểm tra quota, upload ảnh, gọi Fal.ai và kéo thanh trượt Trước/Sau
 * [Hàm / Thành phần chính]: VirtualTryOnModal, GUEST_TRYON_STORAGE_KEY, fileInputRef, onKeyDown, timer, handleSelectFile, validationError, handleFileInputChange
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  History,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  getTryOnQuota,
  inferTryOnCategory,
  requestVirtualTryOn,
  validateTryOnFile,
  type TryOnCategory,
  type TryOnGarmentPhotoType,
  type TryOnQuota,
} from "../../services/tryOnService";
import { useAuth } from "../../contexts/useAuth";
import "./virtual-tryon.css";

interface VirtualTryOnModalProps {
  isOpen: boolean;
  onClose: () => void;
  productId?: number;
  productName: string;
  garmentImageUrl: string;
}

const CATEGORY_OPTIONS: { value: TryOnCategory; label: string }[] = [
  { value: "auto", label: "Tự động nhận diện (Khuyên dùng)" },
  { value: "tops", label: "Áo (Tops)" },
  { value: "bottoms", label: "Quần / Chân váy (Bottoms)" },
  { value: "one-pieces", label: "Váy liền / Đầm / Set đồ (One-pieces)" },
];

const PHOTO_TYPE_OPTIONS: { value: TryOnGarmentPhotoType; label: string }[] = [
  { value: "auto", label: "Tự động nhận diện (Auto)" },
  { value: "flat-lay", label: "Ảnh áo/quần rời, tách nền (Flat-lay)" },
  { value: "model", label: "Ảnh có người mẫu mặc (Model)" },
];

export default function VirtualTryOnModal({
  isOpen,
  onClose,
  productId,
  productName,
  garmentImageUrl,
}: VirtualTryOnModalProps) {
  const { isAuthenticated } = useAuth();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [userPreviewUrl, setUserPreviewUrl] = useState<string>("");
  const [customCategory, setCustomCategory] = useState<{
    productName: string;
    value: TryOnCategory;
  } | null>(null);
  const [garmentPhotoType, setGarmentPhotoType] =
    useState<TryOnGarmentPhotoType>("flat-lay");
  const [loading, setLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [resultImageUrl, setResultImageUrl] = useState<string>("");
  const [savedToHistory, setSavedToHistory] = useState(false);
  const [error, setError] = useState<string>("");
  const [dragging, setDragging] = useState(false);
  const [compareMode, setCompareMode] = useState<"slider" | "side">("slider");
  const [sliderPos, setSliderPos] = useState(50);
  const [quota, setQuota] = useState<TryOnQuota | null>(null);

  const GUEST_TRYON_STORAGE_KEY = "eva_guest_tryon_used";

  const fileInputRef = useRef<HTMLInputElement>(null);

  const category: TryOnCategory =
    customCategory?.productName === productName
      ? customCategory.value
      : inferTryOnCategory(productName);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    getTryOnQuota()
      .then((data) => {
        if (!active) return;
        if (!isAuthenticated && localStorage.getItem(GUEST_TRYON_STORAGE_KEY) === "1") {
          setQuota({ isGuest: true, used: 1, limit: 1, remaining: 0 });
        } else {
          setQuota(data);
        }
      })
      .catch(() => {
        // Bỏ qua nếu không tải được quota ban đầu
      });
    return () => {
      active = false;
    };
  }, [isOpen, isAuthenticated]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, loading, onClose]);

  useEffect(() => {
    if (!loading) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    return () => {
      if (userPreviewUrl) {
        URL.revokeObjectURL(userPreviewUrl);
      }
    };
  }, [userPreviewUrl]);

  if (!isOpen) return null;

  const handleSelectFile = (file: File | null) => {
    if (!file) return;

    const validationError = validateTryOnFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError("");
    setResultImageUrl("");
    if (userPreviewUrl) {
      URL.revokeObjectURL(userPreviewUrl);
    }
    setSelectedFile(file);
    setUserPreviewUrl(URL.createObjectURL(file));
  };

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    handleSelectFile(file);
    event.target.value = "";
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0] || null;
    handleSelectFile(file);
  };

  const handleTryOn = async () => {
    if (!selectedFile) {
      setError("Vui lòng chọn ảnh chân dung hoặc ảnh toàn thân trước khi thử đồ.");
      return;
    }

    if (!isAuthenticated && localStorage.getItem(GUEST_TRYON_STORAGE_KEY) === "1") {
      setError(
        "Khách chưa đăng nhập chỉ được thử đồ miễn phí 1 lần. Vui lòng đăng nhập để thử tối đa 3 lần mỗi ngày."
      );
      setQuota({ isGuest: true, used: 1, limit: 1, remaining: 0 });
      return;
    }

    if (quota && quota.remaining <= 0) {
      setError(
        quota.isGuest
          ? "Khách chưa đăng nhập chỉ được thử đồ miễn phí 1 lần. Vui lòng đăng nhập để thử tối đa 3 lần mỗi ngày."
          : "Bạn đã dùng hết 3 lượt thử đồ AI miễn phí trong hôm nay. Vui lòng quay lại vào ngày mai."
      );
      return;
    }

    try {
      setElapsedSec(0);
      setLoading(true);
      setError("");
      setSavedToHistory(false);
      const output = await requestVirtualTryOn({
        userFile: selectedFile,
        garmentImageUrl,
        category,
        garmentPhotoType,
        productId,
      });
      setResultImageUrl(output.imageUrl);
      setSavedToHistory(output.savedToHistory);
      if (output.quota) {
        setQuota(output.quota);
      }
      if (!isAuthenticated) {
        localStorage.setItem(GUEST_TRYON_STORAGE_KEY, "1");
      }
      setSliderPos(50);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể xử lý thử đồ ảo lúc này. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetPhoto = () => {
    setResultImageUrl("");
    setError("");
    setSelectedFile(null);
    if (userPreviewUrl) {
      URL.revokeObjectURL(userPreviewUrl);
      setUserPreviewUrl("");
    }
  };

  const handleDownloadResult = async () => {
    if (!resultImageUrl) return;
    try {
      const response = await fetch(resultImageUrl);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `eva-tryon-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(resultImageUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div
      className="tryon-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Thử quần áo ảo bằng AI"
      onClick={() => {
        if (!loading) onClose();
      }}
    >
      <div className="tryon-modal" onClick={(e) => e.stopPropagation()}>
        <div className="tryon-modal-header">
          <div>
            <span className="tryon-eyebrow">
              <Sparkles size={13} />
              EVA VIRTUAL TRY-ON AI
            </span>
            <h2>Thử đồ ảo trực tiếp</h2>
            {quota && (
              <p style={{ margin: "4px 0 0", fontSize: "13px", color: quota.remaining > 0 ? "#4b5563" : "#b91c1c" }}>
                {quota.isGuest
                  ? quota.remaining > 0
                    ? `Khách chưa đăng nhập: còn ${quota.remaining}/1 lượt thử miễn phí (Đăng nhập để nhận 3 lượt/ngày).`
                    : "Bạn đã dùng hết 1 lượt thử miễn phí. Vui lòng đăng nhập để thử tối đa 3 lần/ngày."
                  : quota.remaining > 0
                    ? `Số lượt thử đồ hôm nay còn lại: ${quota.remaining}/${quota.limit} lượt.`
                    : "Bạn đã dùng hết 3/3 lượt thử đồ miễn phí hôm nay. Vui lòng quay lại vào ngày mai."}
              </p>
            )}
          </div>
          <button
            type="button"
            className="tryon-close-btn"
            onClick={onClose}
            disabled={loading}
            aria-label="Đóng cửa sổ thử đồ"
          >
            <X size={19} />
          </button>
        </div>

        <div className="tryon-modal-body">
          <div className="tryon-grid">
            {/* Cột trái: Thông tin sản phẩm đang thử */}
            <aside className="tryon-garment-panel">
              <div className="tryon-garment-thumb">
                <img src={garmentImageUrl} alt={productName} />
              </div>

              <div className="tryon-garment-info">
                <small>Trang phục đang thử</small>
                <strong>{productName}</strong>
              </div>

              <div className="tryon-category-field">
                <label htmlFor="tryon-category-select">Loại trang phục</label>
                <select
                  id="tryon-category-select"
                  value={category}
                  disabled={loading}
                  onChange={(e) =>
                    setCustomCategory({
                      productName,
                      value: e.target.value as TryOnCategory,
                    })
                  }
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="tryon-category-field">
                <label htmlFor="tryon-photo-type-select">Kiểu ảnh sản phẩm</label>
                <select
                  id="tryon-photo-type-select"
                  value={garmentPhotoType}
                  disabled={loading}
                  onChange={(e) =>
                    setGarmentPhotoType(e.target.value as TryOnGarmentPhotoType)
                  }
                >
                  {PHOTO_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <small style={{ color: "#6b7280", fontSize: "11px", lineHeight: 1.4 }}>
                  Chọn <strong>Flat-lay</strong> nếu ảnh là áo/quần rời; chọn{" "}
                  <strong>Model</strong> nếu ảnh sản phẩm có người mẫu mặc.
                </small>
              </div>
            </aside>

            {/* Cột phải: Tải ảnh / Loading / So sánh kết quả */}
            <div className="tryon-stage">
              <div className="tryon-tip-banner">
                <Sparkles size={16} />
                <span>
                  Chọn ảnh đứng thẳng, đủ sáng, chỉ có 1 người trong khung hình để kết quả đẹp nhất.
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={handleFileInputChange}
              />

              {loading ? (
                <div className="tryon-loading-stage" aria-live="polite">
                  <div className="tryon-spinner" />
                  <h3>AI đang mặc thử trang phục cho bạn...</h3>
                  <p>
                    Quá trình thường mất khoảng 5–15 giây ({elapsedSec}s). Vui lòng giữ nguyên cửa sổ.
                  </p>
                </div>
              ) : resultImageUrl ? (
                <>
                  <div className="tryon-result-toolbar">
                    <strong style={{ fontSize: 14, color: "#202a3d" }}>
                      Kết quả thử đồ AI
                    </strong>
                    <div className="tryon-mode-tabs">
                      <button
                        type="button"
                        className={`tryon-mode-tab ${compareMode === "slider" ? "active" : ""}`}
                        onClick={() => setCompareMode("slider")}
                      >
                        Kéo so sánh Trước / Sau
                      </button>
                      <button
                        type="button"
                        className={`tryon-mode-tab ${compareMode === "side" ? "active" : ""}`}
                        onClick={() => setCompareMode("side")}
                      >
                        Xem song song
                      </button>
                    </div>
                  </div>

                  {compareMode === "slider" ? (
                    <div className="tryon-compare-slider-wrap">
                      <img
                        src={resultImageUrl}
                        alt="Ảnh sau khi thử đồ AI"
                        className="tryon-compare-img"
                      />
                      <img
                        src={userPreviewUrl}
                        alt="Ảnh gốc trước khi thử"
                        className="tryon-compare-img"
                        style={{
                          clipPath: `inset(0 ${100 - sliderPos}% 0 0)`,
                        }}
                      />
                      <span className="tryon-compare-badge left">Trước</span>
                      <span className="tryon-compare-badge right">Sau (AI)</span>

                      <div
                        className="tryon-compare-divider"
                        style={{ left: `${sliderPos}%` }}
                      >
                        <div className="tryon-compare-handle">↔</div>
                      </div>

                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={sliderPos}
                        aria-label="Thanh kéo so sánh trước và sau"
                        className="tryon-compare-range"
                        onChange={(e) => setSliderPos(Number(e.target.value))}
                      />
                    </div>
                  ) : (
                    <div className="tryon-side-by-side">
                      <div className="tryon-side-card">
                        <span className="tryon-compare-badge left">Trước</span>
                        <img src={userPreviewUrl} alt="Ảnh gốc trước khi thử" />
                      </div>
                      <div className="tryon-side-card">
                        <span className="tryon-compare-badge right">Sau (AI)</span>
                        <img src={resultImageUrl} alt="Ảnh sau khi thử đồ AI" />
                      </div>
                    </div>
                  )}

                  <div className="tryon-actions-row">
                    <button
                      type="button"
                      className="tryon-primary-btn"
                      onClick={handleDownloadResult}
                    >
                      <Download size={17} />
                      Tải ảnh về
                    </button>
                    <button
                      type="button"
                      className="tryon-secondary-btn"
                      onClick={handleResetPhoto}
                    >
                      <RefreshCw size={16} />
                      Thử ảnh khác
                    </button>

                    {savedToHistory && (
                      <Link
                        to="/try-on-history"
                        className="tryon-secondary-btn"
                        onClick={onClose}
                        style={{ textDecoration: "none" }}
                      >
                        <History size={16} />
                        Xem lịch sử thử đồ
                      </Link>
                    )}
                  </div>

                  {savedToHistory ? (
                    <p
                      className="tryon-privacy-note"
                      style={{ color: "#15803d", marginTop: "10px" }}
                    >
                      <CheckCircle2 size={14} />
                      Trang phục này đã được tự động lưu vào mục Lịch sử thử đồ của bạn.
                    </p>
                  ) : !isAuthenticated ? (
                    <p className="tryon-privacy-note" style={{ marginTop: "10px" }}>
                      <History size={14} />
                      <Link
                        to="/login"
                        onClick={onClose}
                        style={{ color: "#b55869", fontWeight: 600 }}
                      >
                        Đăng nhập
                      </Link>{" "}
                      để tự động lưu lại các trang phục bạn đã thử.
                    </p>
                  ) : null}
                </>
              ) : (
                <>
                  {!userPreviewUrl ? (
                    <div
                      className={`tryon-dropzone ${dragging ? "dragging" : ""}`}
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={handleDrop}
                    >
                      <div className="tryon-dropzone-icon">
                        <Upload size={24} />
                      </div>
                      <h3>Tải lên ảnh chân dung hoặc toàn thân</h3>
                      <p>Kéo thả ảnh vào đây hoặc nhấn để chọn tệp (JPG, PNG, WEBP · Tối đa 5MB)</p>
                    </div>
                  ) : (
                    <div className="tryon-preview-box">
                      <img src={userPreviewUrl} alt="Ảnh người dùng tải lên" />
                      <button
                        type="button"
                        className="tryon-change-photo-chip"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload size={13} />
                        Đổi ảnh khác
                      </button>
                    </div>
                  )}

                  {error && (
                    <div className="tryon-error-box" role="alert">
                      <AlertCircle size={17} />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="tryon-actions-row">
                    <button
                      type="button"
                      className="tryon-primary-btn"
                      disabled={!selectedFile}
                      onClick={handleTryOn}
                    >
                      <Sparkles size={17} />
                      Bắt đầu thử đồ ảo
                    </button>
                  </div>

                  <p className="tryon-privacy-note">
                    <ShieldCheck size={14} />
                    Ảnh của bạn chỉ dùng để xử lý thử đồ và không được lưu trữ lâu dài.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

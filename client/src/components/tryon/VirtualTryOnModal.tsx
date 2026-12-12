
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

import { useTryOn } from "../../hooks/useTryOn";
import {
  useObjectUrl,
  useTryOnImage,
} from "../../hooks/useTryOnImage";

import {
  downloadTryOnImage,
  tryOnError,
} from "../../services/tryOnService";

import { prepareTryOnImage } from "../../utils/tryOnImage";

import { inferTryOnCategory } from "../../utils/tryOnCategory";

import type {
  TryOnProduct,
  TryOnState,
  TryOnCategory,
  TryOnGarmentPhotoType,
} from "../../types/tryOn";

import "./virtual-tryon.css";

interface VirtualTryOnModalProps {
  ownerId: string;
  product: TryOnProduct;
  onClose: () => void;
}

const labels: Record<TryOnState, string> = {
  RESERVED: "Đang chuẩn bị lượt thử đồ…",
  SUBMITTING: "Đang gửi ảnh…",
  PROCESSING: "AI đang mặc thử trang phục cho bạn...",
  UNKNOWN: "Đang xác minh kết quả thử đồ…",
  STORING: "Đang lưu ảnh kết quả…",
  SUCCEEDED: "Ảnh thử đồ đã sẵn sàng",
  FAILED: "Chưa tạo được ảnh thử đồ.",
  STORAGE_FAILED: "Chưa thể lưu ảnh kết quả.",
};

export default function VirtualTryOnModal({
  ownerId,
  product,
  onClose,
}: VirtualTryOnModalProps) {
  const trial = useTryOn(ownerId, product);
  const [category, setCategory] = useState<TryOnCategory>(
    () => inferTryOnCategory(product.categoryName, product.name)
  );

  const [garmentPhotoType, setGarmentPhotoType] =
    useState<TryOnGarmentPhotoType>("auto");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState("");
  const [downloading, setDownloading] = useState(false);

  const [consentVersion, setConsentVersion] =
    useState<string | null>(null);

  const [compareMode, setCompareMode] =
    useState<"slider" | "side">("slider");

  const [sliderPos, setSliderPos] = useState(50);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileOperation = useRef(0);
  const download = useRef<AbortController | null>(null);

  const original = useObjectUrl(photo);
  const historyId = trial.job?.historyId ?? null;
  const result = useTryOnImage(historyId);

  const quota = trial.quota;
  const version = quota?.consentVersion;
  const job = trial.job;
  const recovering = trial.canResend && !trial.submitting;
  const canChoosePhoto = !trial.tracking || recovering;

  const status =
    job?.errorCode === "TRYON_RESULT_PENDING_VERIFICATION"
      ? labels.UNKNOWN
      : job
        ? labels[job.state]
        : null;

  useEffect(() => {
    const element = dialogRef.current;

    element?.showModal();

    return () => {
      element?.close();
    };
  }, []);

 useEffect(() => {
  const operationRef = fileOperation;
  const downloadRef = download;

  return () => {
    operationRef.current++;
    downloadRef.current?.abort();
  };
}, []);

  async function choose(file: File | undefined) {
    if (!file || !canChoosePhoto) return;

    const operation = ++fileOperation.current;

    setLocalError("");
    setPhoto(null);
    setPreparing(true);
    setConsentVersion(null);

    try {
      const prepared = await prepareTryOnImage(file);

      if (operation === fileOperation.current) {
        setPhoto(prepared);
      }
    } catch (error) {
      if (operation === fileOperation.current) {
        setLocalError(
          error instanceof Error
            ? error.message
            : "Không thể xử lý ảnh."
        );
      }
    } finally {
      if (operation === fileOperation.current) {
        setPreparing(false);
      }
    }
  }

  async function save(id: string) {
    if (download.current) return;

    const controller = new AbortController();

    download.current = controller;

    setDownloading(true);
    setLocalError("");

    try {
      await downloadTryOnImage(id, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        setLocalError(tryOnError(error).message);
      }
    } finally {
      download.current = null;

      if (!controller.signal.aborted) {
        setDownloading(false);
      }
    }
  }

  function resetPhoto() {
    fileOperation.current++;

    setPhoto(null);
    setPreparing(false);
    setConsentVersion(null);
    setLocalError("");
    setSliderPos(50);
    setCompareMode("slider");

    trial.startAgain();
  }

  const canSubmit =
    !!photo &&
    !preparing &&
    !!version &&
    consentVersion === version &&
    !!quota?.canSubmit;

  const consent = version && (
    <label className="tryon-consent">
      <input
        type="checkbox"
        checked={consentVersion === version}
        onChange={(event) =>
          setConsentVersion(event.target.checked ? version : null)
        }
      />
      <span>Tôi đồng ý gửi ảnh cá nhân đến dịch vụ AI để xử lý thử đồ.</span>
    </label>
  );

  return (
    <dialog
      ref={dialogRef}
      className="tryon-modal eva-quynh-tryon"
      aria-label="Thử quần áo ảo bằng AI"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {/* HEADER */}
      <div className="tryon-modal-header">
        <div>
          <span className="tryon-eyebrow">
            <Sparkles size={13} />
            EVA VIRTUAL TRY-ON AI
          </span>

          <h2>Thử đồ ảo trực tiếp</h2>

          {quota ? (
            <>
              <p
                style={{
                  margin: "4px 0 0",
                  fontSize: "13px",
                  color:
                    quota.customer.remaining > 0
                      ? "#4b5563"
                      : "#b91c1c",
                }}
              >
                Số lượt thử đồ hôm nay còn lại:{" "}
                {quota.customer.remaining}/
                {quota.customer.limit} lượt.
              </p>
            </>
          ) : (
            <p className="tryon-quota-message">
              {trial.quotaError ||
                "Đang kiểm tra lượt thử đồ..."}
            </p>
          )}
        </div>

        <button
          type="button"
          className="tryon-close-btn"
          onClick={onClose}
          aria-label="Đóng cửa sổ thử đồ"
        >
          <X size={19} />
        </button>
      </div>

      <div className="tryon-modal-body">
        <div className="tryon-grid">
          {/* CỘT TRÁI */}
          <aside className="tryon-garment-panel">
            <div className="tryon-garment-thumb">
              {product.imageUrl ? (
                <img
                  src={product.imageUrl}
                  alt={product.name}
                />
              ) : (
                <span>Chưa có ảnh sản phẩm</span>
              )}
            </div>

            <div className="tryon-garment-info">
              <small>Trang phục đang thử</small>
              <strong>{product.name}</strong>
            </div>

            <div className="tryon-category-field">
              <label htmlFor="tryon-category-select">
                Loại trang phục
              </label>

              <select
                id="tryon-category-select"
                value={trial.options?.category ?? category}
                disabled={trial.tracking || trial.submitting}
                onChange={(event) =>
                  setCategory(event.target.value as TryOnCategory)
                }
              >
                <option value="auto">Tự động nhận diện</option>
                <option value="tops">Áo (Tops)</option>
                <option value="bottoms">
                  Quần / Chân váy (Bottoms)
                </option>
                <option value="one-pieces">
                  Váy liền / Đầm (One-pieces)
                </option>
              </select>
            </div>

            <div className="tryon-category-field">
              <label htmlFor="tryon-photo-type-select">
                Kiểu ảnh sản phẩm
              </label>

              <select
                id="tryon-photo-type-select"
                value={trial.options?.garmentPhotoType ?? garmentPhotoType}
                disabled={trial.tracking || trial.submitting}
                onChange={(event) =>
                  setGarmentPhotoType(
                    event.target.value as TryOnGarmentPhotoType
                  )
                }
              >
                <option value="auto">
                  Tự động nhận diện (Auto)
                </option>
                <option value="flat-lay">
                  Ảnh áo/quần rời, tách nền (Flat-lay)
                </option>
                <option value="model">
                  Ảnh có người mẫu mặc (Model)
                </option>
              </select>

              <small style={{
                color: "#6b7280",
                fontSize: "11px",
                lineHeight: 1.4
              }}>
                Chọn <strong>Flat-lay</strong> nếu ảnh chỉ có
                trang phục; chọn <strong>Model</strong> nếu ảnh
                có người mẫu mặc.
              </small>
            </div>

            <Link
              to="/try-on/history"
              className="tryon-secondary-btn"
              onClick={onClose}
            >
              <History size={16} />
              Lịch sử thử đồ
            </Link>

            {trial.quotaError && (
              <button
                type="button"
                className="tryon-secondary-btn"
                onClick={trial.refreshQuota}
              >
                Kiểm tra lại hạn mức
              </button>
            )}
          </aside>

          {/* CỘT PHẢI */}
          <div className="tryon-stage">
            <div className="tryon-tip-banner">
              <Sparkles size={16} />
              <span>
                Chọn ảnh đứng thẳng, đủ sáng, chỉ có 1
                người trong khung hình để kết quả đẹp nhất.
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              aria-label="Chọn ảnh cá nhân"
              disabled={preparing || !canChoosePhoto}
              onChange={(event) => {
                void choose(event.target.files?.[0]);
                event.target.value = "";
              }}
            />

            {!trial.tracking ? (
              <>
                {!original ? (
                  <button
                    type="button"
                    className={`tryon-dropzone ${
                      dragging ? "dragging" : ""
                    }`}
                    disabled={preparing}
                    onClick={() =>
                      fileInputRef.current?.click()
                    }
                    onDragOver={(event) => {
                      event.preventDefault();

                      if (!preparing) {
                        setDragging(true);
                      }
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(event) => {
                      event.preventDefault();
                      setDragging(false);

                      if (!preparing) {
                        void choose(
                          event.dataTransfer.files[0]
                        );
                      }
                    }}
                  >
                    <div className="tryon-dropzone-icon">
                      <Upload size={24} />
                    </div>

                    <h3>
                      {preparing
                        ? "Đang chuẩn bị ảnh..."
                        : "Tải lên ảnh chân dung hoặc toàn thân"}
                    </h3>

                    <p>
                      Kéo thả ảnh vào đây hoặc nhấn để
                      chọn tệp (JPG, PNG, WEBP · Tối đa
                      12 MB)
                    </p>
                  </button>
                ) : (
                  <div className="tryon-preview-box">
                    <img
                      src={original}
                      alt="Ảnh cá nhân đã chọn"
                    />

                    <button
                      type="button"
                      className="tryon-change-photo-chip"
                      onClick={() =>
                        fileInputRef.current?.click()
                      }
                    >
                      <Upload size={13} />
                      Đổi ảnh khác
                    </button>
                  </div>
                )}

                {version ? consent : (
                  quota && (
                    <p className="tryon-privacy-note">
                      Thử đồ AI hiện chưa mở để gửi ảnh.
                    </p>
                  )
                )}

                {version && quota && !quota.canSubmit && (
                  <div className="tryon-error-box">
                    <AlertCircle size={17} />

                    <div>
                      {quota.customer.remaining === 0
                        ? "Bạn đã hết lượt thử đồ hôm nay."
                        : quota.global.remaining === 0
                          ? "Hệ thống đã hết lượt thử đồ hôm nay."
                          : "Đang có lượt thử đồ chạy hoặc chờ xác minh."}

                      <button
                        type="button"
                        className="tryon-text-btn"
                        onClick={trial.refreshQuota}
                      >
                        Kiểm tra lại
                      </button>
                    </div>
                  </div>
                )}

                <div className="tryon-actions-row">
                  <button
                    type="button"
                    className="tryon-primary-btn"
                    disabled={!canSubmit}
                    onClick={() => {
                      if (photo && canSubmit) {
                        void trial.submit(photo, false, {
                          category,
                          garmentPhotoType,
                        });
                      }
                    }}
                  >
                    <Sparkles size={17} />
                    Bắt đầu thử đồ ảo
                  </button>
                </div>

                <p className="tryon-privacy-note">
                  <ShieldCheck size={14} />
                  Ảnh cá nhân được gửi đến dịch vụ AI để
                  xử lý. EVA không lưu ảnh gốc trong lịch
                  sử. Ảnh kết quả được lưu riêng tư tối đa
                  30 ngày hoặc đến khi bạn xóa ảnh.
                </p>
              </>
            ) : (
              <>
                {/* TRẠNG THÁI XỬ LÝ */}
                {!trial.finished && !recovering && (
                  <div
                    className="tryon-loading-stage"
                    aria-live="polite"
                  >
                    <div className="tryon-spinner" />

                    <h3>
                      {trial.submitting
                        ? "Đang gửi ảnh..."
                        : status ||
                          "Đang kiểm tra yêu cầu..."}
                    </h3>

                    <p>
                      {job?.state === "UNKNOWN"
                        ? "Hệ thống đang xác minh kết quả. Bạn có thể đóng cửa sổ và quay lại sau."
                        : "Hệ thống đang xử lý yêu cầu thử đồ của bạn."}
                    </p>
                  </div>
                )}

                {/* KẾT QUẢ */}
                {job?.state === "SUCCEEDED" &&
                  result.url && (
                    <>
                      <div className="tryon-result-toolbar">
                        <strong
                          style={{
                            fontSize: 14,
                            color: "#202a3d",
                          }}
                        >
                          Kết quả thử đồ AI
                        </strong>

                        {original && (
                          <div className="tryon-mode-tabs">
                            <button
                              type="button"
                              className={`tryon-mode-tab ${
                                compareMode === "slider"
                                  ? "active"
                                  : ""
                              }`}
                              onClick={() =>
                                setCompareMode("slider")
                              }
                            >
                              Kéo so sánh Trước / Sau
                            </button>

                            <button
                              type="button"
                              className={`tryon-mode-tab ${
                                compareMode === "side"
                                  ? "active"
                                  : ""
                              }`}
                              onClick={() =>
                                setCompareMode("side")
                              }
                            >
                              Xem song song
                            </button>
                          </div>
                        )}
                      </div>

                      {original &&
                      compareMode === "slider" ? (
                        <div className="tryon-compare-slider-wrap">
                          <img
                            src={result.url}
                            alt="Ảnh sau khi thử đồ AI"
                            className="tryon-compare-img"
                          />

                          <img
                            src={original}
                            alt="Ảnh gốc trước khi thử"
                            className="tryon-compare-img"
                            style={{
                              clipPath: `inset(0 ${
                                100 - sliderPos
                              }% 0 0)`,
                            }}
                          />

                          <span className="tryon-compare-badge left">
                            Trước
                          </span>

                          <span className="tryon-compare-badge right">
                            Sau (AI)
                          </span>

                          <div
                            className="tryon-compare-divider"
                            style={{
                              left: `${sliderPos}%`,
                            }}
                          >
                            <div className="tryon-compare-handle">
                              ↔
                            </div>
                          </div>

                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={sliderPos}
                            aria-label="Thanh kéo so sánh trước và sau"
                            className="tryon-compare-range"
                            onChange={(event) =>
                              setSliderPos(
                                Number(event.target.value)
                              )
                            }
                          />
                        </div>
                      ) : original ? (
                        <div className="tryon-side-by-side">
                          <div className="tryon-side-card">
                            <span className="tryon-compare-badge left">
                              Trước
                            </span>

                            <img
                              src={original}
                              alt="Ảnh gốc trước khi thử"
                            />
                          </div>

                          <div className="tryon-side-card">
                            <span className="tryon-compare-badge right">
                              Sau (AI)
                            </span>

                            <img
                              src={result.url}
                              alt="Ảnh sau khi thử đồ"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="tryon-preview-box">
                          <img
                            src={result.url}
                            alt="Kết quả thử đồ AI"
                          />
                        </div>
                      )}

                      <p
                        className="tryon-privacy-note"
                        style={{ color: "#15803d" }}
                      >
                        <CheckCircle2 size={14} />
                        Ảnh kết quả đã được lưu vào lịch
                        sử thử đồ của bạn.
                      </p>
                    </>
                  )}

                {job?.state === "SUCCEEDED" &&
                  !result.url && (
                    <div className="tryon-tip-banner">
                      <span>
                        {!historyId
                          ? "Ảnh không còn trong lịch sử."
                          : result.failed
                            ? "Không tải được ảnh kết quả."
                            : "Đang tải ảnh kết quả..."}
                      </span>

                      {result.failed && (
                        <button
                          type="button"
                          className="tryon-secondary-btn"
                          onClick={result.retry}
                        >
                          Tải lại ảnh
                        </button>
                      )}
                    </div>
                  )}

                {trial.finished &&
                  job?.state !== "SUCCEEDED" && (
                    <div className="tryon-error-box">
                      <AlertCircle size={17} />

                      <div>
                        <strong>
                          {status || "Chưa thể xử lý yêu cầu."}
                        </strong>

                        {job?.quotaState === "RELEASED" && (
                          <p>Lượt thử đã được hoàn lại.</p>
                        )}

                        {job?.state === "STORAGE_FAILED" &&
                          job.errorCode ===
                            "TRYON_STORAGE_UNAVAILABLE" && (
                            <p>
                              EVA đang thử lưu lại ảnh
                              hiện có.
                            </p>
                          )}
                      </div>
                    </div>
                  )}

                {recovering && photo && consent}
                <div className="tryon-actions-row">
                  {result.url && historyId && (
                    <button
                      type="button"
                      className="tryon-primary-btn"
                      disabled={downloading}
                      onClick={() => void save(historyId)}
                    >
                      <Download size={17} />

                      {downloading
                        ? "Đang tải ảnh..."
                        : "Tải ảnh về"}
                    </button>
                  )}

                  {recovering && (!photo || trial.error) && (
                    <button
                      type="button"
                      className="tryon-secondary-btn"
                      disabled={preparing}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload size={16} />
                      Chọn lại đúng ảnh đã gửi
                    </button>
                  )}

                  {recovering &&
                    photo &&
                    version &&
                    consentVersion === version && (
                      <button
                        type="button"
                        className="tryon-secondary-btn"
                        onClick={() =>
                          void trial.submit(photo, true)
                        }
                      >
                        Gửi lại cùng yêu cầu
                      </button>
                    )}

                  {trial.finished || trial.keyExpired ? (
                    <button
                      type="button"
                      className="tryon-secondary-btn"
                      onClick={resetPhoto}
                    >
                      <RefreshCw size={16} />
                      Thử ảnh khác
                    </button>
                  ) : (
                    !trial.submitting && (
                      <button
                        type="button"
                        className="tryon-secondary-btn"
                        disabled={trial.polling}
                        onClick={trial.checkAgain}
                      >
                        Kiểm tra trạng thái
                      </button>
                    )
                  )}

                  {job?.state === "SUCCEEDED" && (
                    <Link
                      to="/try-on/history"
                      className="tryon-secondary-btn"
                      onClick={onClose}
                    >
                      <History size={16} />
                      Xem lịch sử thử đồ
                    </Link>
                  )}
                </div>
              </>
            )}

            {(localError || trial.error) && (
              <div
                className="tryon-error-box"
                role="alert"
              >
                <AlertCircle size={17} />
                <span>{localError || trial.error}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}

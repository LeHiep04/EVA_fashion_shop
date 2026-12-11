import { useEffect, useRef, useState } from "react";
import { Download, RefreshCw, ShieldCheck, Sparkles, Upload } from "lucide-react";
import { Link } from "react-router-dom";
import TryOnDialog from "./TryOnDialog";
import { useTryOn } from "../../hooks/useTryOn";
import { useObjectUrl, useTryOnImage } from "../../hooks/useTryOnImage";
import { downloadTryOnImage, tryOnError } from "../../services/tryOnService";
import { prepareTryOnImage } from "../../utils/tryOnImage";
import type { TryOnProduct, TryOnState } from "../../types/tryOn";

const labels: Record<TryOnState, string> = {
  RESERVED: "Đang chuẩn bị lượt thử đồ…", SUBMITTING: "Đang gửi ảnh…", PROCESSING: "Đang tạo ảnh thử đồ…",
  UNKNOWN: "Đang xác minh kết quả. Bạn có thể đóng cửa sổ và quay lại sau.", STORING: "Đang lưu ảnh kết quả…",
  SUCCEEDED: "Ảnh thử đồ đã sẵn sàng", FAILED: "Chưa tạo được ảnh thử đồ.", STORAGE_FAILED: "Chưa thể lưu ảnh kết quả.",
};

export default function VirtualTryOnModal({ ownerId, product, onClose }: { ownerId: string; product: TryOnProduct; onClose: () => void }) {
  const trial = useTryOn(ownerId, product);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [consentVersion, setConsentVersion] = useState<string | null>(null);
  const [localError, setLocalError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const fileOperation = useRef(0);
  const download = useRef<AbortController | null>(null);
  const original = useObjectUrl(photo);
  const historyId = trial.job?.historyId ?? null;
  const result = useTryOnImage(historyId);

  useEffect(() => () => { fileOperation.current++; download.current?.abort(); }, []);

  async function choose(file: File | undefined) {
    if (!file || trial.tracking) return;
    const operation = ++fileOperation.current;
    setLocalError("");
    setPhoto(null);
    setPreparing(true);
    try {
      const prepared = await prepareTryOnImage(file);
      if (operation === fileOperation.current) setPhoto(prepared);
    } catch (error) {
      if (operation === fileOperation.current) setLocalError(error instanceof Error ? error.message : "Không thể xử lý ảnh.");
    } finally { if (operation === fileOperation.current) setPreparing(false); }
  }

  async function save(id: string) {
    if (download.current) return;
    const controller = new AbortController();
    download.current = controller;
    setDownloading(true);
    setLocalError("");
    try { await downloadTryOnImage(id, controller.signal); }
    catch (error) { if (!controller.signal.aborted) setLocalError(tryOnError(error).message); }
    finally { download.current = null; if (!controller.signal.aborted) setDownloading(false); }
  }

  const version = trial.quota?.consentVersion;
  const quota = trial.quota;
  const job = trial.job;
  const status = job?.errorCode === "TRYON_RESULT_PENDING_VERIFICATION" ? labels.UNKNOWN : job ? labels[job.state] : null;

  return <TryOnDialog title="Thử đồ AI" onClose={onClose}>
    <div className="tryon-grid">
      <aside className="tryon-garment-panel">
        {product.imageUrl && <div className="tryon-garment-thumb"><img src={product.imageUrl} alt={product.name} /></div>}
        <strong>{product.name}</strong>
        <div className="tryon-quota" aria-live="polite">
          {quota ? <>
            <span>Còn <strong>{quota.customer.remaining}/{quota.customer.limit}</strong> lượt hôm nay</span>
            <small>Hệ thống còn {quota.global.remaining}/{quota.global.limit} lượt</small>
          </> : <span>{trial.quotaError || "Đang kiểm tra lượt thử…"}</span>}
          {trial.quotaError && <button type="button" className="tryon-text-btn" onClick={trial.refreshQuota}>Kiểm tra lại</button>}
        </div>
        <Link className="tryon-history-link" to="/try-on/history">Lịch sử thử đồ</Link>
      </aside>
      <div className="tryon-stage">
        {!trial.tracking && <>
          <label className="tryon-dropzone">
            {original ? <img src={original} alt="Ảnh cá nhân đã chọn" /> : <Upload size={28} aria-hidden="true" />}
            <span>{preparing ? "Đang chuẩn bị ảnh…" : original ? "Đổi ảnh cá nhân" : "Chọn ảnh cá nhân"}</span>
            {!original && <small>JPG, PNG hoặc WebP, tối đa 12 MB</small>}
            <input type="file" aria-label="Chọn ảnh cá nhân" accept="image/jpeg,image/png,image/webp"
              onChange={event => { void choose(event.target.files?.[0]); event.target.value = ""; }} />
          </label>
          <div className="tryon-tip-banner"><ShieldCheck size={20} aria-hidden="true" />
            <span>Ảnh cá nhân được gửi tới dịch vụ AI để xử lý yêu cầu. EVA không lưu ảnh gốc trong lịch sử. Chỉ bạn có thể xem ảnh kết quả, trong 30 ngày hoặc đến khi bạn xóa ảnh.</span>
          </div>
          {version ? <label className="tryon-consent"><input type="checkbox" checked={consentVersion === version}
            onChange={event => setConsentVersion(event.target.checked ? version : null)} /> Tôi đồng ý gửi ảnh để thử đồ AI.</label>
            : quota && <p role="status">Thử đồ AI hiện chưa mở để gửi ảnh.</p>}
          {version && quota && !quota.canSubmit && <p role="status">{quota.customer.remaining === 0 ? "Bạn đã hết lượt thử đồ hôm nay." : quota.global.remaining === 0 ? "Hệ thống đã hết lượt thử đồ hôm nay." : "Đang có lượt thử đồ chạy. Hãy kiểm tra lại sau."} <button type="button" className="tryon-text-btn" onClick={trial.refreshQuota}>Làm mới quota</button></p>}
          <button type="button" className="tryon-primary" disabled={!photo || preparing || !version || consentVersion !== version || !quota?.canSubmit}
            onClick={() => { if (photo) void trial.submit(photo); }}><Sparkles size={17} aria-hidden="true" /> Tạo ảnh thử đồ</button>
        </>}

        {trial.tracking && <>
          <div className={`tryon-job-status${trial.finished ? " is-finished" : ""}`} role="status" aria-live="polite">
            {!trial.finished && <span className="tryon-spinner" aria-hidden="true" />}
            <div><strong>{trial.submitting ? "Đang gửi ảnh…" : status ?? "Đang kiểm tra yêu cầu đã gửi…"}</strong>
              {job?.quotaState === "RELEASED" && <p>Lượt thử đã được hoàn lại.</p>}
              {job?.state === "STORAGE_FAILED" && job.errorCode === "TRYON_STORAGE_UNAVAILABLE" && <p>EVA đang thử lưu lại ảnh hiện có.</p>}
            </div>
          </div>
          {job?.state === "SUCCEEDED" && <>
            {result.url ? <div className="tryon-comparison" aria-label="So sánh ảnh thử đồ">
              {original && <figure><img src={original} alt="Ảnh gốc của bạn" /><figcaption>Ảnh gốc</figcaption></figure>}
              <figure><img src={result.url} alt="Ảnh kết quả thử đồ" /><figcaption>Kết quả thử đồ</figcaption></figure>
            </div> : <p role="status">{!historyId ? "Ảnh không còn trong lịch sử." : result.failed ? "Không tải được ảnh kết quả." : "Đang tải ảnh kết quả…"}</p>}
            {result.failed && <button type="button" className="tryon-secondary" onClick={result.retry}>Tải lại ảnh</button>}
          </>}
          <div className="tryon-actions">
            {result.url && historyId && <button type="button" className="tryon-primary" disabled={downloading} onClick={() => void save(historyId)}><Download size={17} /> Tải ảnh</button>}
            {trial.canResend && photo && version && consentVersion === version && !trial.submitting && <button type="button" className="tryon-secondary" onClick={() => void trial.submit(photo, true)}>Gửi lại cùng yêu cầu</button>}
            {trial.finished || trial.keyExpired ? <button type="button" className="tryon-secondary" onClick={() => {
              setPhoto(null); setConsentVersion(null); setLocalError(""); trial.startAgain();
            }}><RefreshCw size={16} /> Thử lại</button> :
              !trial.submitting && <button type="button" className="tryon-secondary" disabled={trial.polling} onClick={trial.checkAgain}>Kiểm tra trạng thái</button>}
          </div>
        </>}
        {(localError || trial.error) && <p className="tryon-error" role="alert">{localError || trial.error}</p>}
      </div>
    </div>
  </TryOnDialog>;
}

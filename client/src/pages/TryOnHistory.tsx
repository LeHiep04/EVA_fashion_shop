import { useEffect, useRef, useState } from "react";
import { Download, ImageOff, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import TryOnDialog from "../components/tryon/TryOnDialog";
import { useTryOnImage } from "../hooks/useTryOnImage";
import { deleteTryOnHistory, downloadTryOnImage, getTryOnHistory, getTryOnHistoryItem, tryOnError } from "../services/tryOnService";
import type { TryOnHistoryItem } from "../types/tryOn";

const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });

function HistoryImage({ item, large = false }: { item: TryOnHistoryItem; large?: boolean }) {
  const [expiredId, setExpiredId] = useState<string | null>(null);
  useEffect(() => {
    if (item.imageState !== "READY") return;
    let timer: number;
    const deadline = Date.parse(item.expiresAt);
    const check = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) setExpiredId(item.id);
      else timer = window.setTimeout(check, Math.min(remaining, 2_100_000_000));
    };
    timer = window.setTimeout(check, 0);
    return () => window.clearTimeout(timer);
  }, [item.id, item.expiresAt, item.imageState]);
  const expired = item.imageState === "EXPIRED" || expiredId === item.id;
  const image = useTryOnImage(item.imageState === "READY" && !expired ? item.id : null);
  return <div className={`tryon-history-image${large ? " is-large" : ""}`}>
    {image.url ? <img src={image.url} alt={`Ảnh thử đồ ${item.product.name ?? "của bạn"}`} /> :
      <div className="tryon-image-empty"><ImageOff size={27} aria-hidden="true" />
        <span>{expired ? "Ảnh đã hết hạn" : image.failed || item.imageState === "MISSING" ? "Ảnh không còn khả dụng" : "Đang tải ảnh…"}</span>
      </div>}
  </div>;
}

export default function TryOnHistory() {
  const [items, setItems] = useState<TryOnHistoryItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [detail, setDetail] = useState<TryOnHistoryItem | null>(null);
  const [confirm, setConfirm] = useState<TryOnHistoryItem | null>(null);
  const [busy, setBusy] = useState(false);
  const listRequest = useRef<AbortController | null>(null);
  const action = useRef<AbortController | null>(null);

  async function load(cursor: string | null) {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setLoading(true);
    setError("");
    try {
      const page = await getTryOnHistory(cursor, controller.signal);
      if (controller.signal.aborted) return;
      setItems(current => cursor ? [...current, ...page.items.filter(item => !current.some(existing => existing.id === item.id))] : page.items);
      setNext(page.nextCursor);
    } catch (error) { if (!controller.signal.aborted) setError(tryOnError(error).message); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void load(null), 0);
    return () => { window.clearTimeout(timer); listRequest.current?.abort(); action.current?.abort(); };
  }, []);

  async function perform(work: (signal: AbortSignal) => Promise<void>) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(true);
    setActionError("");
    try { await work(controller.signal); }
    catch (error) { if (!controller.signal.aborted) setActionError(tryOnError(error).message); }
    finally { action.current = null; if (!controller.signal.aborted) setBusy(false); }
  }

  return <section className="tryon-history-page container">
    <div className="tryon-history-heading"><div><h1>Lịch sử thử đồ</h1><p>Ảnh kết quả riêng tư được lưu trong 30 ngày.</p></div><Link to="/products">Xem sản phẩm</Link></div>
    {error && <p role="alert" className="tryon-error">{error} <button type="button" className="tryon-text-btn" onClick={() => void load(items.length ? next : null)}>Thử tải lại</button></p>}
    {actionError && !confirm && !detail && <p role="alert" className="tryon-error">{actionError}</p>}
    {!loading && !error && !items.length && <div className="tryon-history-empty"><ImageOff size={32} /><p>Bạn chưa có ảnh thử đồ.</p><Link to="/products">Chọn trang phục để thử</Link></div>}
    <div className="tryon-history-grid">
      {items.map(item => <article key={item.id} className="tryon-history-card">
        <HistoryImage item={item} />
        <div className="tryon-history-card-body">
          <h2>{item.product.name || "Sản phẩm đã thử"}</h2>
          <time dateTime={item.createdAt}>{dateFormat.format(new Date(item.createdAt))}</time>
          <div className="tryon-actions">
            <button type="button" className="tryon-secondary" disabled={busy} onClick={() => void perform(async signal => {
              const value = await getTryOnHistoryItem(item.id, signal);
              if (!signal.aborted) setDetail(value);
            })}>Xem chi tiết</button>
            <button type="button" className="tryon-text-btn" disabled={busy} onClick={() => { setActionError(""); setConfirm(item); }}><Trash2 size={16} /> Xóa</button>
          </div>
        </div>
      </article>)}
    </div>
    {loading && <p role="status">Đang tải lịch sử…</p>}
    {next && !loading && <button type="button" className="tryon-secondary tryon-more" onClick={() => void load(next)}>Xem thêm</button>}
    {detail && <TryOnDialog title="Chi tiết ảnh thử đồ" onClose={() => { setDetail(null); setActionError(""); }}>
      <div className="tryon-history-detail">
        <HistoryImage item={detail} large />
        <div><h3>{detail.product.name || "Sản phẩm đã thử"}</h3>
          <p>Ngày thử {dateFormat.format(new Date(detail.createdAt))}</p>
          <p>Hạn xem ảnh {dateFormat.format(new Date(detail.expiresAt))}</p>
          {detail.product.id && detail.product.available && <Link to={`/products/${encodeURIComponent(detail.product.id)}`}>Xem sản phẩm</Link>}
          <div className="tryon-actions">
            {detail.imageState === "READY" && <button type="button" className="tryon-primary" disabled={busy}
              onClick={() => void perform(signal => downloadTryOnImage(detail.id, signal))}><Download size={17} /> Tải ảnh</button>}
          </div>
          {actionError && <p role="alert" className="tryon-error">{actionError}</p>}
        </div>
      </div>
    </TryOnDialog>}
    {confirm && <TryOnDialog title="Xóa ảnh thử đồ?" onClose={() => { if (!busy) setConfirm(null); }}>
      <p>Ảnh sẽ biến mất khỏi lịch sử. Việc xóa không hoàn lại lượt thử đã dùng.</p>
      {actionError && <p role="alert" className="tryon-error">{actionError}</p>}
      <div className="tryon-actions">
        <button type="button" className="tryon-secondary" disabled={busy} onClick={() => setConfirm(null)}>Giữ ảnh</button>
        <button type="button" className="tryon-primary" disabled={busy} onClick={() => void perform(async signal => {
          await deleteTryOnHistory(confirm.id, signal);
          if (signal.aborted) return;
          listRequest.current?.abort();
          setLoading(false);
          setItems(current => current.filter(item => item.id !== confirm.id));
          setConfirm(null);
        })}>Xác nhận xóa</button>
      </div>
    </TryOnDialog>}
  </section>;
}

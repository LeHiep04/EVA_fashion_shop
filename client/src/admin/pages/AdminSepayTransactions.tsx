import { useEffect, useState } from "react";
import { fetchSepayDetail, fetchSepayLedger, vnd } from "../../services/adminSepayService";
import type { SepayLedgerPage, SepayLedgerRow } from "../../types/adminSepay";
import { SepayLedgerDetail, SepayLedgerTable } from "../components/SepayLedger";
import "./AdminSepayTransactions.css";

const initialFilters = { q: "", outcome: "", reason: "", from: "", to: "" };
const utc = (value: string) => new Date(value).toISOString();

export default function AdminSepayTransactions() {
  const [input, setInput] = useState(initialFilters);
  const [query, setQuery] = useState<Record<string, string>>({});
  const [review, setReview] = useState(true);
  const [cursor, setCursor] = useState("");
  const [pages, setPages] = useState<string[]>([]);
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<{ query: typeof query; cursor: string; review: boolean; retry: number; page?: SepayLedgerPage }>();
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<{ id: string; row?: SepayLedgerRow }>();
  useEffect(() => {
    const controller = new AbortController();
    void fetchSepayLedger(review, { ...query, ...(cursor ? { cursor } : {}) }, controller.signal)
      .then(page => { if (!controller.signal.aborted) setLoaded({ query, cursor, review, retry, page }); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({ query, cursor, review, retry }); });
    return () => controller.abort();
  }, [query, cursor, review, retry]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    void fetchSepayDetail(selected, controller.signal)
      .then(row => { if (!controller.signal.aborted) setDetail({ id: selected, row }); })
      .catch(() => { if (!controller.signal.aborted) setDetail({ id: selected }); });
    return () => controller.abort();
  }, [selected]);
  const current = loaded?.query === query && loaded.cursor === cursor && loaded.review === review && loaded.retry === retry ? loaded : undefined;
  const page = current?.page;
  function reset() { setCursor(""); setPages([]); setSelected(""); }
  return <main className="sepay-admin">
    <h1>Đối soát thanh toán SePay</h1>
    {page && <div className="sepay-admin-summary">
      <div><span>Giao dịch cần đối soát</span><strong>{BigInt(page.summary.review_count).toLocaleString("vi-VN")}</strong></div>
      <div><span>Tiền vào cần đối soát</span><strong>{vnd(page.summary.review_in_vnd)}</strong></div>
    </div>}
    <form className="sepay-admin-filters" onSubmit={event => {
      event.preventDefault();
      const { q, outcome, reason, from, to } = input;
      setQuery({ ...(q.trim() && { q: q.trim() }), ...(outcome && { outcome }), ...(reason && { reason }),
        ...(from && { from: utc(from) }), ...(to && { to: utc(to) }) });
      reset();
    }}>
      <label>Phạm vi<select value={review ? "review" : "all"} onChange={e => { setReview(e.target.value === "review"); reset(); }}>
        <option value="review">Cần đối soát</option><option value="all">Tất cả</option></select></label>
      <label>Mã tham chiếu hoặc chuyển khoản<input value={input.q} maxLength={150} onChange={e => setInput({ ...input, q: e.target.value })} /></label>
      <label>Trạng thái<select value={input.outcome} onChange={e => setInput({ ...input, outcome: e.target.value })}>
        <option value="">Tất cả</option><option value="APPLIED">Đã áp dụng</option><option value="REVIEW">Cần đối soát</option><option value="IGNORED">Đã bỏ qua</option>
      </select></label>
      <label>Nguyên nhân<select value={input.reason} onChange={e => setInput({ ...input, reason: e.target.value })}>
        <option value="">Tất cả</option>{[["AMOUNT_UNDER", "Thiếu tiền"], ["AMOUNT_OVER", "Thừa tiền"], ["PAYMENT_OUTSIDE_WINDOW", "Ngoài thời hạn"],
          ["CODE_MEMO_MISMATCH", "Sai nội dung"], ["RECEIVER_MISMATCH", "Sai tài khoản"], ["ORDER_NOT_FOUND", "Không rõ đơn"],
          ["ALREADY_SETTLED", "Sau khi đã PAID"], ["PAYMENT_TIME_UNCERTAIN", "Giờ giao dịch chưa rõ"]].map(([code, label]) =>
          <option key={code} value={code}>{label}</option>)}
      </select></label>
      <label>Từ<input type="datetime-local" value={input.from} onChange={e => setInput({ ...input, from: e.target.value })} /></label>
      <label>Đến<input type="datetime-local" value={input.to} onChange={e => setInput({ ...input, to: e.target.value })} /></label>
      <button>Lọc giao dịch</button>
    </form>
    {!current ? <p role="status">Đang tải giao dịch…</p> : !page ? <div role="alert">
      Không thể đọc danh sách giao dịch. <button type="button" onClick={() => setRetry(x => x + 1)}>Thử lại</button>
    </div> : page.items.length ? <SepayLedgerTable rows={page.items} select={setSelected} />
      : <p>Không có giao dịch phù hợp.</p>}
    <nav aria-label="Phân trang giao dịch">
      <button disabled={!pages.length} onClick={() => { setCursor(pages.at(-1) ?? ""); setPages(pages.slice(0, -1)); }}>Trang trước</button>
      <button disabled={!page?.next_cursor} onClick={() => { if (page?.next_cursor) { setPages([...pages, cursor]); setCursor(page.next_cursor); } }}>Trang sau</button>
    </nav>
    {selected && <section aria-label="Chi tiết giao dịch">
      <h2>Chi tiết giao dịch</h2><button onClick={() => setSelected("")}>Đóng chi tiết</button>
      {detail?.id !== selected ? <p role="status">Đang tải chi tiết…</p>
        : detail.row ? <SepayLedgerDetail row={detail.row} /> : <p role="alert">Không thể tải chi tiết giao dịch.</p>}
    </section>}
  </main>;
}

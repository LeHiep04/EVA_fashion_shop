import { useEffect, useRef, useState } from "react";
import { cancelMyOrder, getOrderApiError } from "../../services/orderService";

export default function CancelOrderModal({ id, onClose, onCancelled }: {id:string; onClose:()=>void; onCancelled:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [uncertain,setUncertain] = useState(false);

  useEffect(() => {
    const current = dialog.current;
    current?.showModal();
    return () => current?.close();
  },[]);

  async function submit() {
    if (pending.current || uncertain) return;
    pending.current = true; setBusy(true); setError("");
    try { await cancelMyOrder(id); onCancelled(); }
    catch (error) {
      const result = getOrderApiError(error,"Không thể hủy đơn hàng.");
      setError(result.message);
      setUncertain(!result.status || result.status >= 500);
    } finally { pending.current = false; setBusy(false); }
  }

  return <dialog className="customer-cancel-dialog" ref={dialog} aria-labelledby="customer-cancel-title"
    onCancel={event => {event.preventDefault(); if(!pending.current) onClose();}}>
    <h2 id="customer-cancel-title">Hủy đơn #{id}?</h2>
    <p>Đơn hàng đã hủy sẽ không tiếp tục được giao.</p>
    {error && <p role="alert">{error}</p>}
    <div>
      <button type="button" className="order-query-refresh" disabled={busy} onClick={onClose}>Đóng</button>
      {uncertain ? <button type="button" className="order-query-refresh" onClick={onCancelled}>Kiểm tra trạng thái</button> :
        <button type="button" className="order-query-refresh" disabled={busy} onClick={() => void submit()}>{busy ? "Đang hủy…" : "Xác nhận hủy đơn"}</button>}
    </div>
  </dialog>;
}

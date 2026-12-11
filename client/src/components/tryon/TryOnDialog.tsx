import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import "./virtual-tryon.css";

export default function TryOnDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return <dialog ref={dialog} className="tryon-modal" aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="tryon-modal-header">
      <h2>{title}</h2>
      <button type="button" className="tryon-close-btn" aria-label="Đóng" onClick={onClose}><X size={19} /></button>
    </header>
    <div className="tryon-modal-body">{children}</div>
  </dialog>;
}

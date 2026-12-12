import { useId, useState } from "react";
import type { CartPricing } from "../../services/voucherService";
import "../../styles/purchase-pricing.css";

interface Props {
  code: string;
  voucher?: CartPricing["voucher"];
  error?: string | null;
  disabled?: boolean;
  checking?: boolean;
  onChange: (code: string) => void;
}

export default function VoucherEntry({ code, voucher, error, disabled, checking, onChange }: Props) {
  const id = useId();
  const [input, setInput] = useState(code);

  return (
    <form className="purchase-voucher" onSubmit={(event) => {
      event.preventDefault();
      const next = input.trim().toUpperCase();
      if (next && !disabled && !checking) onChange(next);
    }}>
      {voucher ? (
        <div className="purchase-voucher-applied">
          <strong>{voucher.ma_code} · Đã áp dụng</strong>
          <button type="button" disabled={disabled} onClick={() => { setInput(""); onChange(""); }}>Bỏ mã</button>
        </div>
      ) : (
        <>
          <label htmlFor={id}>Mã giảm giá</label>
          <div className="purchase-voucher-entry">
            <input id={id} value={input} maxLength={50} disabled={disabled} onChange={(event) => setInput(event.target.value)} />
            <button type="submit" disabled={disabled || checking || !input.trim()}>Áp dụng</button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

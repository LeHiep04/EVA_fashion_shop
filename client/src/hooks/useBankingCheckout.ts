import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { createBankingOrder, getBankingQuote } from "../services/paymentService";
import type { ShippingQuoteRequest } from "../services/checkoutService";
import type { BankingDraft } from "../types/payment";

type Quote = Awaited<ReturnType<typeof getBankingQuote>>;
type Marker = { key: string; quote: string; digest: string };
async function fingerprint(draft: BankingDraft) {
  const bytes = new TextEncoder().encode(JSON.stringify(draft));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
}

function readMarker(storageKey: string): Marker | null {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return null;
  const marker = JSON.parse(raw) as Partial<Marker> | null;
  if (!marker || typeof marker.key !== "string" || typeof marker.quote !== "string" || typeof marker.digest !== "string"
      || !/^[\w-]{43}$/.test(marker.quote) || !/^[a-f0-9]{64}$/.test(marker.digest)) throw new Error("Không thể đọc yêu cầu đang chờ.");
  return { key: marker.key, quote: marker.quote, digest: marker.digest };
}

export function useBankingCheckout(input: ShippingQuoteRequest | null, owner: string) {
  const storageKey = `eva_banking_checkout:${owner}`;
  const [resolved, setResolved] = useState<{ input: ShippingQuoteRequest; quote: Quote; revision: string | null }>();
  const [expiredQuoteId, setExpiredQuoteId] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const [holding, setHolding] = useState(() => {
    try { return Boolean(readMarker(storageKey)); } catch { return false; }
  });
  const attempt = useRef<{ key: string; draft: BankingDraft } | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== storageKey) return;
      setResolved(undefined);
      setRefresh(value => value + 1);
      try { setHolding(Boolean(readMarker(storageKey))); } catch { setHolding(true); }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);
  useEffect(() => {
    if (!input || import.meta.env.VITE_BANKING_CHECKOUT_ENABLED !== "true") return;
    const controller = new AbortController();
    let expiryTimer: number | undefined;
    const timer = window.setTimeout(() => {
      void Promise.resolve().then(async () => {
        const revision = localStorage.getItem(storageKey + ":revision");
        return { quote: await getBankingQuote(input, controller.signal), revision };
      }).then(result => {
        if (controller.signal.aborted) return;
        setResolved({ input, ...result });
        expiryTimer = window.setTimeout(() => setExpiredQuoteId(result.quote.id), Math.max(0, result.quote.expiry - Date.now()));
      }).catch(() => { if (!controller.signal.aborted) setResolved(undefined); });
    }, 150);
    return () => { clearTimeout(timer); window.clearTimeout(expiryTimer); controller.abort(); };
  }, [input, refresh, storageKey]);

  const current = resolved?.input === input ? resolved?.quote : undefined;
  const expired = current != null && current.id === expiredQuoteId;
  const quote = expired ? undefined : current;
  const refreshQuote = () => { setResolved(undefined); setRefresh(value => value + 1); };
  async function submit(note: string, recovering: boolean) {
    if (!navigator.locks) throw new Error("Trình duyệt chưa hỗ trợ giữ yêu cầu chuyển khoản an toàn.");
    return navigator.locks.request(storageKey, { ifAvailable: true }, async lock => {
      if (!lock) throw new Error("Yêu cầu chuyển khoản đang được xử lý ở tab khác.");
      const marker = readMarker(storageKey);
      if (!recovering && resolved?.revision !== localStorage.getItem(storageKey + ":revision")) {
        setResolved(undefined);
        setRefresh(value => value + 1);
        throw new Error("Báo giá đã thay đổi ở tab khác. Vui lòng kiểm tra lại.");
      }
      if (Boolean(marker) !== recovering) {
        setHolding(Boolean(marker));
        throw new Error("Trạng thái yêu cầu đã thay đổi. Vui lòng kiểm tra lại.");
      }
      const saved = attempt.current?.key === marker?.key ? attempt.current?.draft : undefined;
      const draft = saved ?? (input && quote ? {
        phuong_thuc: "BANKING" as const, ma_dia_chi: input.ma_dia_chi, ma_voucher: input.ma_voucher,
        items: input.items, ghi_chu: note.trim(), quote_id: marker?.quote ?? quote.id, expected_pricing: quote.pricing,
      } : undefined);
      if (!draft || (!marker && (!quote || quote.expiry <= Date.now()))) {
        if (!marker) { setResolved(undefined); setRefresh(value => value + 1); }
        throw new Error("Chưa có báo giá phù hợp. Vui lòng kiểm tra lại giỏ hàng và lịch sử đơn.");
      }
      const digest = await fingerprint(draft);
      if (marker && marker.digest !== digest) throw new Error("Thông tin đặt hàng đã thay đổi. Vui lòng kiểm tra lịch sử đơn hàng.");
      const key = marker?.key ?? crypto.randomUUID();
      localStorage.setItem(storageKey, JSON.stringify({ key, quote: draft.quote_id, digest }));
      setHolding(true);
      attempt.current = { key, draft };
      setHasDraft(true);
      try {
        const result = await createBankingOrder(draft, key);
        localStorage.setItem(storageKey + ":revision", key);
        localStorage.removeItem(storageKey);
        attempt.current = null;
        setHasDraft(false);
        setHolding(false);
        return result;
      } catch (error) {
        const code: unknown = axios.isAxiosError(error) ? error.response?.data?.code : undefined;
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        if (!marker && (code === "BANKING_UNAVAILABLE" || code === "SHIPPING_CHECKOUT_FAILED" ||
            (status && status < 500 && !["CHECKOUT_IDEMPOTENCY_CONFLICT", "SHIPPING_QUOTE_IN_USE", "SHIPPING_QUOTE_ALREADY_USED"].includes(String(code))))) {
          localStorage.removeItem(storageKey);
          attempt.current = null;
          setHasDraft(false);
          setHolding(false);
          setResolved(undefined);
          setRefresh(value => value + 1);
        }
        throw new Error("Chưa thể hoàn tất đặt hàng chuyển khoản. Nếu yêu cầu đang chờ, hãy kiểm tra lại bằng cùng lượt đặt.", { cause: error });
      }
    });
  }
  return { quote, expired, refreshQuote, submit, holding, canRecover: Boolean(quote || hasDraft) };
}

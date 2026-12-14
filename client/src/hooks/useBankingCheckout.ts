import { useEffect, useState } from "react";
import { getBankingQuote } from "../services/paymentService";
import type { ShippingQuoteRequest } from "../services/checkoutService";

type Quote = Awaited<ReturnType<typeof getBankingQuote>>;

export function useBankingCheckout(input: ShippingQuoteRequest | null) {
  const [resolved, setResolved] = useState<{ input: ShippingQuoteRequest; quote: Quote }>();
  const [expiredQuoteId, setExpiredQuoteId] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!input || import.meta.env.VITE_BANKING_CHECKOUT_ENABLED !== "true") return;
    const controller = new AbortController();
    let expiryTimer: number | undefined;
    const timer = window.setTimeout(() => {
      void getBankingQuote(input, controller.signal).then(quote => {
        if (controller.signal.aborted) return;
        setResolved({ input, quote });
        expiryTimer = window.setTimeout(() => setExpiredQuoteId(quote.id), Math.max(0, quote.expiry - Date.now()));
      }).catch(() => { if (!controller.signal.aborted) setResolved(undefined); });
    }, 150);
    return () => { clearTimeout(timer); window.clearTimeout(expiryTimer); controller.abort(); };
  }, [input, refresh]);

  const current = resolved?.input === input ? resolved?.quote : undefined;
  const expired = current != null && current.id === expiredQuoteId;
  const refreshQuote = () => { setResolved(undefined); setRefresh(value => value + 1); };
  return { quote: expired ? undefined : current, expired, refreshQuote };
}

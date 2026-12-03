import { useCallback, useEffect, useMemo, useState } from "react";
import { getAddressError, getCheckoutShippingQuote, type ShippingQuoteData, type ShippingQuoteRequest } from "../services/checkoutService";

export type CheckoutShippingState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "expired" }
  | { status: "ready"; data: ShippingQuoteData }
  | { status: "error"; message: string };

export function useCheckoutShippingQuote(input: ShippingQuoteRequest | null) {
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(value => value + 1), []);
  const request = useMemo(() => input && { input, attempt }, [input, attempt]);
  const [resolved, setResolved] = useState<{ request: typeof request; state: CheckoutShippingState }>();

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    let expiryTimer: number | undefined;
    function publish(state: CheckoutShippingState) {
      if (!controller.signal.aborted) setResolved({ request, state });
    }
    const startTimer = window.setTimeout(() => {
      void getCheckoutShippingQuote(request.input, controller.signal).then(data => {
        if (controller.signal.aborted) return;
        const remaining = Date.parse(data.shipping_quote.expires_at) - Date.now();
        if (!Number.isFinite(remaining) || remaining <= 0) {
          publish({ status: "expired" });
          return;
        }
        publish({ status: "ready", data });
        expiryTimer = window.setTimeout(() => publish({ status: "expired" }), remaining);
      }).catch((error: unknown) => {
        publish({ status: "error", message: getAddressError(error, "Chưa thể tính phí vận chuyển. Vui lòng thử lại.") });
      });
    }, 100);
    return () => {
      controller.abort();
      window.clearTimeout(startTimer);
      window.clearTimeout(expiryTimer);
    };
  }, [request]);

  const state: CheckoutShippingState = !request ? { status: "idle" }
    : resolved?.request === request ? resolved.state : { status: "loading" };
  return { state, refresh };
}

import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { resolveCheckoutOrder, type CreatedOrder } from "../services/checkoutService";
import { bearerForSession, currentSession, sessionEpoch } from "../services/sessionClient";

type Submit = (key: string, credential: string) => Promise<CreatedOrder>;
const scope = (owner: string) => `eva_checkout_intent:${owner}`;
const oldBanking = (owner: string) => `eva_banking_checkout:${owner}`;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function marker(owner: string): string | null {
  const key = localStorage.getItem(scope(owner));
  const legacy = key === null ? localStorage.getItem(oldBanking(owner)) : null;
  const value: unknown = legacy === null ? key : JSON.parse(legacy)?.key;
  if (value !== null && (typeof value !== "string" || !uuid.test(value))) throw new Error("Không thể đọc mã lượt đặt đang chờ.");
  return value;
}

export function hasCheckoutIntent(owner: string) {
  try { return Boolean(marker(owner)); } catch { return true; }
}

function mayHaveCommitted(error: unknown) {
  if (!isAxiosError(error) || !error.response) return true;
  return error.response.status >= 500 || error.response.status === 401 || error.response.status === 403 ||
    ["CHECKOUT_IDEMPOTENCY_CONFLICT", "SHIPPING_QUOTE_ALREADY_USED", "SHIPPING_QUOTE_IN_USE"].includes(error.response.data?.code);
}

export function useCheckoutIntent(owner: string) {
  const storage = scope(owner);
  const revisionKey = storage + ":revision";
  const [holding, setHolding] = useState(() => hasCheckoutIntent(owner));
  const [canRetry, setCanRetry] = useState(false);
  const pending = useRef<{ key: string; submit: Submit }>(null);
  const [revision, setRevision] = useState(() => {
    try { return localStorage.getItem(revisionKey); } catch { return null; }
  });
  const [epoch] = useState(sessionEpoch);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storage || event.key === oldBanking(owner) || event.key === null) setHolding(hasCheckoutIntent(owner));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [owner, storage]);

  const isCurrentSession = () => {
    const session = currentSession();
    return sessionEpoch() === epoch && session?.user.vai_tro === "CUSTOMER" && String(session.user.ma_tk) === owner;
  };
  const withLock = (action: (token: string) => Promise<CreatedOrder | null>) => {
    if (!navigator.locks || !crypto.randomUUID) throw new Error("Trình duyệt cần hỗ trợ giữ lượt đặt hàng an toàn.");
    return navigator.locks.request(storage, { ifAvailable: true }, async lock => {
      if (!lock) throw new Error("Lượt đặt hàng đang được xử lý ở tab khác.");
      const credential = await bearerForSession(epoch);
      if (!credential || !isCurrentSession()) throw new Error("Phiên đăng nhập vừa thay đổi. Vui lòng tải lại trang.");
      return action(credential);
    });
  };

  function finish(key: string, confirmed: boolean) {
    if (!isCurrentSession()) return;
    if (confirmed) {
      localStorage.setItem(revisionKey, key);
      setRevision(key);
    }
    localStorage.removeItem(storage);
    localStorage.removeItem(oldBanking(owner));
    pending.current = null;
    setHolding(false);
    setCanRetry(false);
  }

  const start = (submit: Submit) => withLock(async token => {
    if (marker(owner)) {
      setHolding(true);
      throw new Error("Có lượt đặt đang chờ. Vui lòng kiểm tra lượt đặt trước.");
    }
    if (localStorage.getItem(revisionKey) !== revision) throw new Error("Lượt đặt đã thay đổi ở tab khác. Vui lòng tải lại trang để kiểm tra giỏ hàng.");
    const key = crypto.randomUUID();
    localStorage.setItem(storage, key);
    pending.current = { key, submit };
    setHolding(true);
    setCanRetry(true);
    try {
      const order = await submit(key, token);
      finish(key, true);
      return order;
    } catch (error) {
      if (!mayHaveCommitted(error)) finish(key, false);
      throw error;
    }
  });

  const retry = () => withLock(async token => {
    const attempt = pending.current;
    if (!attempt || attempt.key !== marker(owner)) throw new Error("Lượt đặt đã thay đổi. Vui lòng kiểm tra kết quả.");
    const order = await attempt.submit(attempt.key, token);
    finish(attempt.key, true);
    return order;
  });

  const recover = () => withLock(async token => {
    const key = marker(owner);
    if (!key) { setHolding(false); return null; }
    const order = await resolveCheckoutOrder(key, token);
    finish(key, Boolean(order));
    return order;
  });

  return { holding, canRetry, start, retry, recover, isCurrentSession };
}

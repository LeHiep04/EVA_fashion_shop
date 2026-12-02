import { createContext, useContext, useEffect, useState } from "react";
import { getFlashSaleSchedule, type FlashSaleSchedule } from "../services/voucherService";

interface FlashSaleState {
  schedule: FlashSaleSchedule | null;
  clockOffset: number;
  priceVersion: string;
  quoteVersion: string;
}

const initialState: FlashSaleState = { schedule: null, clockOffset: 0, priceVersion: "[]", quoteVersion: "[][]" };
export const FlashSaleContext = createContext(initialState);
export const useFlashSale = () => useContext(FlashSaleContext);

const POLL_INTERVAL = 30_000;
const ACTIVE_POLL_INTERVAL = 5_000;
const CHANGE_EVENT = "eva:flash-sale-change";

export function notifyFlashSaleChanged() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
  try {
    localStorage.setItem(CHANGE_EVENT, String(Date.now()));
  } catch {
    // Tab hiện tại vẫn nhận sự kiện kể cả khi trình duyệt chặn localStorage.
  }
}

export function subscribeToFlashSaleChanges(refresh: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === CHANGE_EVENT) refresh();
  };
  window.addEventListener(CHANGE_EVENT, refresh);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, refresh);
    window.removeEventListener("storage", onStorage);
  };
}

export function useFlashSaleSchedule() {
  const [state, setState] = useState(initialState);

  useEffect(() => {
    let timer: number | undefined;
    let request: AbortController | undefined;

    async function refresh() {
      window.clearTimeout(timer);
      request?.abort();
      const controller = new AbortController();
      request = controller;

      let delay = POLL_INTERVAL;
      try {
        const startedAt = Date.now();
        const schedule = await getFlashSaleSchedule(controller.signal);
        if (controller.signal.aborted) return;

        const clockOffset = schedule.server_time - (startedAt + Date.now()) / 2;
        if (schedule.quota_version !== "[]") delay = ACTIVE_POLL_INTERVAL;
        if (schedule.next_change_at != null) {
          delay = Math.min(delay, Math.max(200, schedule.next_change_at - (Date.now() + clockOffset) + 100));
        }
        setState({
          schedule, clockOffset, priceVersion: schedule.price_version,
          quoteVersion: schedule.price_version + schedule.quota_version,
        });
      } catch {
        if (controller.signal.aborted) return;
      }
      timer = window.setTimeout(refresh, delay);
    }

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    void refresh();
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);
    const unsubscribe = subscribeToFlashSaleChanges(refreshWhenVisible);
    return () => {
      request?.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", refreshWhenVisible);
      unsubscribe();
    };
  }, []);

  return state;
}

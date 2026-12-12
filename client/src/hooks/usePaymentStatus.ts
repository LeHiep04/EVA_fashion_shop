import { useEffect, useState } from "react";
import axios from "axios";
import { readPayment } from "../services/paymentService";
import type { PaymentSnapshot } from "../types/payment";

export function usePaymentStatus(orderId: string) {
  const [snapshot, setSnapshot] = useState<PaymentSnapshot>();
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timeout = 0, ticker = 0, busy = false, terminal = false, failures = 0, deadline = 0;
    let requestId: string | undefined, expiredChecks = 0;
    function tick() {
      setSeconds(Math.max(0, Math.ceil((deadline - performance.now()) / 1000)));
    }
    async function poll() {
      if (busy || terminal || document.hidden || controller.signal.aborted) return;
      busy = true;
      setChecking(true);
      const started = performance.now();
      let gap = 3000;
      try {
        const result = await readPayment(orderId, controller.signal);
        if (controller.signal.aborted) return;
        if (requestId && requestId !== result.requestId) throw new Error("Yêu cầu thanh toán đã thay đổi.");
        requestId = result.requestId;
        deadline = started + Math.max(0, result.expiresAt - result.serverTime);
        tick();
        setSnapshot(result);
        setError("");
        failures = 0;
        terminal = ["PAID", "EXPIRED", "CANCELLED"].includes(result.state);
        if (result.state === "EXPIRING" || deadline <= performance.now()) {
          gap = 15000;
          terminal ||= ++expiredChecks >= 8;
        }
      } catch (reason) {
        if (controller.signal.aborted) return;
        const status = axios.isAxiosError(reason) ? reason.response?.status : undefined;
        terminal = status === 401 || status === 403 || status === 404;
        setError(terminal ? "Không tìm thấy yêu cầu thanh toán của bạn." : "Chưa thể cập nhật thanh toán. Vui lòng thử lại.");
        gap = Math.min(30000, 5000 * 2 ** failures++);
        const retryAfter = axios.isAxiosError(reason) ? Number(reason.response?.headers?.["retry-after"]) : 0;
        if (Number.isFinite(retryAfter)) gap = Math.max(gap, retryAfter * 1000);
      } finally {
        busy = false;
        if (!controller.signal.aborted) setChecking(false);
        if (!terminal && !controller.signal.aborted && !document.hidden) timeout = window.setTimeout(poll, gap);
      }
    }
    function resume() {
      clearTimeout(timeout);
      tick();
      if (!document.hidden && !terminal) {
        deadline = 0;
        setSeconds(0);
        void poll();
      }
    }
    ticker = window.setInterval(tick, 250);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timeout);
      clearInterval(ticker);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [orderId, attempt]);
  return { snapshot, seconds, error, checking, retry: () => {
    setChecking(true);
    setSeconds(0);
    setAttempt(value => value + 1);
  } };
}

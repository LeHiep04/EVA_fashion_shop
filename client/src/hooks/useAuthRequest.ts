import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";

const publicMessages = new Set([
  "Vui lòng nhập email và mật khẩu.",
  "Email hoặc mật khẩu không chính xác.",
  "Vui lòng nhập họ tên, email và mật khẩu.",
  "Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.",
  "Thông tin tài khoản không hợp lệ.",
  "Mật khẩu hiện tại không chính xác.",
  "Mật khẩu mới phải khác mật khẩu hiện tại.",
  "Thông tin đăng nhập đã thay đổi. Vui lòng đăng nhập lại.",
  "Token không hợp lệ hoặc đã hết hạn.",
  "Phiên xác thực không hợp lệ. Vui lòng đăng nhập lại.",
  "Phiên xác thực đã hết hạn hoặc đã kết thúc. Vui lòng đăng nhập lại.",
  "Thông tin xác thực không chính xác hoặc đã được sử dụng.",
]);

function retrySeconds(header: unknown) {
  if (typeof header !== "string" || !header) return 0;
  const seconds = /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - Date.now()) / 1000);
  return Number.isSafeInteger(seconds) ? Math.max(0, Math.min(3600, seconds)) : 0;
}

export function useAuthRequest() {
  const pending = useRef(false);
  const deadline = useRef(0);
  const [loading, setLoading] = useState(false);
  const [waitingUntil, setWaitingUntil] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!waitingUntil) return;
    const timer = window.setTimeout(() => {
      deadline.current = 0;
      setWaitingUntil(0);
      setError("");
    }, Math.max(0, waitingUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [waitingUntil]);

  async function run(work: () => Promise<void>, fallback: string) {
    if (pending.current || deadline.current > Date.now()) return;
    pending.current = true;
    setLoading(true);
    setError("");
    try {
      await work();
    } catch (cause) {
      const response = isAxiosError(cause) ? cause.response : undefined;
      if (response?.status === 429) {
        const seconds = retrySeconds(response.headers["retry-after"]);
        if (seconds) {
          deadline.current = Date.now() + seconds * 1000;
          setWaitingUntil(deadline.current);
        }
        setError(seconds ? `Có quá nhiều yêu cầu. Vui lòng thử lại sau ${seconds} giây.` : "Có quá nhiều yêu cầu. Vui lòng thử lại sau.");
      } else {
        const message = response?.data?.message;
        setError(response && [400, 401, 403, 409, 410].includes(response.status)
          && typeof message === "string" && publicMessages.has(message) ? message : fallback);
      }
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }

  return { run, loading, waiting: Boolean(waitingUntil), error };
}

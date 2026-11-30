import { useEffect, useMemo, useState } from "react";

export function useProductQuery<T>(load: (signal: AbortSignal) => Promise<T>, errorMessage: string) {
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => ({ load, errorMessage, attempt }), [load, errorMessage, attempt]);
  const [result, setResult] = useState<({ data: T } | { error: string }) & { request: typeof request }>();

  useEffect(() => {
    const controller = new AbortController();
    request.load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ request, data });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ request, error: request.errorMessage });
    });
    return () => controller.abort();
  }, [request]);

  const current = result?.request === request ? result : undefined;
  return {
    loading: !current,
    data: current && "data" in current ? current.data : undefined,
    error: current && "error" in current ? current.error : undefined,
    retry: () => setAttempt((value) => value + 1),
  };
}

import { useCallback, useEffect, useMemo, useState } from "react";

export function useProductQuery<T>(
  load: (signal: AbortSignal) => Promise<T>,
  errorMessage: string | ((error: unknown) => string),
  version?: string,
) {
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const request = useMemo(() => ({ load, errorMessage, attempt, version }), [load, errorMessage, attempt, version]);
  const [result, setResult] = useState<({ data: T } | { error: string }) & { request: typeof request }>();

  useEffect(() => {
    const controller = new AbortController();
    request.load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ request, data });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setResult({ request, error: typeof request.errorMessage === "string"
          ? request.errorMessage
          : request.errorMessage(error) });
      }
    });
    return () => controller.abort();
  }, [request]);

  const current = result?.request === request ? result : undefined;
  return {
    loading: !current,
    data: current && "data" in current ? current.data : undefined,
    error: current && "error" in current ? current.error : undefined,
    retry,
  };
}

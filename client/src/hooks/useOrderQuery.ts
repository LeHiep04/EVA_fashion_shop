import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { getOrderApiError } from "../services/orderService";

export function useOrderQuery<T>(load: (signal: AbortSignal) => Promise<T>, fallback: string) {
  const { key } = useLocation();
  const [revision, setRevision] = useState(0);
  const request = useMemo(() => ({ load, fallback, key, revision }), [load, fallback, key, revision]);
  const [result, setResult] = useState<{ request: typeof request; data?: T; error?: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    request.load(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ request, data });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ request, error: getOrderApiError(error, request.fallback).message });
    });
    return () => controller.abort();
  }, [request]);

  useEffect(() => {
    const revalidate = (event: PageTransitionEvent) => {
      if (event.persisted) setRevision((value) => value + 1);
    };
    window.addEventListener("pageshow", revalidate);
    return () => window.removeEventListener("pageshow", revalidate);
  }, []);

  const current = result?.request === request ? result : null;
  return {
    data: current?.data,
    error: current?.error,
    loading: current === null,
    reload: () => setRevision((value) => value + 1),
  };
}

import { useEffect, useRef, useState } from "react";
import { createTryOnKey, getTryOnJob, getTryOnQuota, submitTryOn, tryOnError } from "../services/tryOnService";
import type {
  TryOnJob,
  TryOnProduct,
  TryOnQuota,
  TryOnOptions,
} from "../types/tryOn";

type RequestFields = Pick<TryOnProduct, "imageId" | "variantId"> & {
  consentVersion: string;
};

type Reference = {
  key: string;
  jobId?: string;
  options?: TryOnOptions;
  request?: RequestFields;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function readReference(name: string): Reference | null {
  try {
    const value = JSON.parse(
      sessionStorage.getItem(name) ?? "null"
    );

    if (
      !value ||
      typeof value.key !== "string" ||
      !uuid.test(value.key) ||
      value.key[14] !== "7" ||
      (value.jobId !== undefined && (typeof value.jobId !== "string" || !uuid.test(value.jobId)))
    ) {
      return null;
    }

    if (
      value.options !== undefined &&
      (
        !value.options ||
        !["auto", "tops", "bottoms", "one-pieces"]
          .includes(value.options.category) ||
        !["auto", "flat-lay", "model"]
          .includes(value.options.garmentPhotoType)
      )
    ) {
      return null;
    }

    const request = value.request;
    if (request !== undefined && (
      !request ||
      typeof request.consentVersion !== "string" ||
      !/^[A-Za-z0-9._-]{1,32}$/.test(request.consentVersion) ||
      [request.imageId, request.variantId].some(id =>
        id !== undefined && (typeof id !== "string" || !/^[1-9]\d{0,19}$/.test(id))
      )
    )) return null;

    return {
      key: value.key,
      jobId: value.jobId,
      options: value.options,
      request,
    };
  } catch {
    return null;
  }
}

function saveReference(name: string, value: Reference | null) {
  try {
    if (value) sessionStorage.setItem(name, JSON.stringify(value));
    else sessionStorage.removeItem(name);
  } catch { /* The active modal still tracks the request in memory. */ }
}

export function isTryOnActive(job: TryOnJob) {
  return ["RESERVED", "SUBMITTING", "PROCESSING", "UNKNOWN", "STORING"].includes(job.state) ||
    job.state === "STORAGE_FAILED" && job.errorCode === "TRYON_STORAGE_UNAVAILABLE" ||
    job.state === "FAILED" && job.errorCode === "TRYON_RESULT_PENDING_VERIFICATION";
}

export function useTryOn(ownerId: string, product: TryOnProduct) {
  const storageKey = `eva:try-on:${ownerId}:${product.id}`;
  const [reference, setReference] = useState(() => readReference(storageKey));
  const [job, setJob] = useState<TryOnJob | null>(null);
  const [quota, setQuota] = useState<TryOnQuota | null>(null);
  const [quotaError, setQuotaError] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [polling, setPolling] = useState(false);
  const [checkVersion, setCheckVersion] = useState(0);
  const [quotaVersion, setQuotaVersion] = useState(0);
  const [resendKey, setResendKey] = useState<string | null>(null);
  const [expiredKey, setExpiredKey] = useState<string | null>(null);
  const pending = useRef<AbortController | null>(null);
  const finished = job ? !isTryOnActive(job) : false;
  const key = reference?.key;
  const jobId = reference?.jobId;

  useEffect(() => {
    const controller = new AbortController();
    void getTryOnQuota(controller.signal).then(value => {
      if (controller.signal.aborted) return;
      setQuota(value);
      setQuotaError("");
    }, error => {
      if (controller.signal.aborted) return;
      setQuota(null);
      setQuotaError(tryOnError(error).message);
    });
    return () => controller.abort();
  }, [quotaVersion, finished]);

  useEffect(() => () => pending.current?.abort(), []);

  useEffect(() => {
    if (!reference || submitting || finished) return;
    const { key, jobId } = reference;
    const controller = new AbortController();
    let timer: number;
    let misses = 0;
    const check = async () => {
      if (controller.signal.aborted) return;
      setPolling(true);
      let wait: number;
      try {
        const current = await getTryOnJob({ key, jobId }, controller.signal);
        if (controller.signal.aborted) return;
        misses = 0;
        setError("");
        setJob(current);
        if (!jobId) {
          const next = { ...reference, jobId: current.id };
          saveReference(storageKey, next);
          setReference(next);
          return;
        }
        if (!isTryOnActive(current)) return;
        wait = current.state === "UNKNOWN" || current.pollAfterMs === null ? 10_000 : Math.max(1500, current.pollAfterMs);
      } catch (error) {
        if (controller.signal.aborted) return;
        const failure = tryOnError(error);
        misses++;
        if (!jobId && failure.status === 404) {
          setError(misses >= 5 ? "Chưa tìm thấy yêu cầu. Bạn có thể kiểm tra lại bằng cùng mã yêu cầu." : "Chưa xác nhận được yêu cầu. EVA sẽ kiểm tra lại bằng cùng mã yêu cầu.");
          if (misses >= 5) setResendKey(key);
        }
        else setError(failure.message);
        if (!jobId && failure.status === 410) setExpiredKey(key);
        if (failure.status === 410 || failure.status === 401 || failure.status === 403 || (jobId && failure.status === 404) || misses >= 5) return;
        wait = Math.min(20_000, 2500 * misses);
      } finally {
        if (!controller.signal.aborted) setPolling(false);
      }
      timer = window.setTimeout(check, wait);
    };
    timer = window.setTimeout(check, checkVersion > 0 || !jobId ? 0 : 1500);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [reference, submitting, finished, checkVersion, storageKey]);

  async function submit(
    photo: Blob,
    replay = false,
    options?: TryOnOptions
  ) {
    const recovering = replay && key !== undefined && resendKey === key && !jobId && !job;
    if (pending.current || (reference && !recovering) || (!recovering && !quota?.canSubmit) || !quota?.consentVersion) return;
    const controller = new AbortController();
    pending.current = controller;
    const request = recovering && reference?.request ? reference.request : {
      imageId: product.imageId,
      variantId: product.variantId,
      consentVersion: quota.consentVersion,
    };
    const next: Reference = {
      key: recovering ? key : createTryOnKey(),
      options: recovering ? reference?.options : options,
      request,
    };
    saveReference(storageKey, next);
    setReference(next);
    setSubmitting(true);
    setResendKey(null);
    setError("");
    try {
      const current = await submitTryOn(
        { id: product.id, imageId: request.imageId, variantId: request.variantId },
        photo,
        next.key,
        request.consentVersion,
        controller.signal,
        next.options
      );
      if (controller.signal.aborted) return;
      const accepted = { ...next, jobId: current.id };
      saveReference(storageKey, accepted);
      setReference(accepted);
      setJob(current);
    } catch (error) {
      if (controller.signal.aborted) return;
      const failure = tryOnError(error);
      const definitive = failure.status >= 400 && failure.status < 500 && failure.status !== 408 || failure.code === "TRYON_DISABLED";
      if (definitive && !recovering) {
        saveReference(storageKey, null);
        setReference(null);
        setError(failure.message);
      } else {
        setError("Chưa xác nhận được phản hồi. EVA sẽ kiểm tra yêu cầu đã gửi.");
      }
    } finally {
      if (pending.current === controller) pending.current = null;
      if (!controller.signal.aborted) { setSubmitting(false); setQuotaVersion(value => value + 1); }
    }
  }

  function startAgain() {
    if (!finished && (job || reference) && (!key || expiredKey !== key)) return;
    saveReference(storageKey, null);
    setReference(null);
    setJob(null);
    setError("");
    setQuotaVersion(value => value + 1);
  }

  return { job, quota, quotaError, error, submitting, polling, tracking: Boolean(reference), finished, submit, startAgain,
    options: reference?.options,
    canResend: Boolean(key && resendKey === key && !job && !jobId), keyExpired: Boolean(key && expiredKey === key),
    refreshQuota: () => setQuotaVersion(value => value + 1), checkAgain: () => setCheckVersion(value => value + 1) };
}

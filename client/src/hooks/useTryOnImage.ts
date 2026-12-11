import { useEffect, useState } from "react";
import { fetchTryOnImage } from "../services/tryOnService";

export function useObjectUrl(blob: Blob | null) {
  const [value, setValue] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    // Object URLs are external resources tied to the lifetime of the blob.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return value?.blob === blob ? value.url : null;
}

export function useTryOnImage(id: string | null) {
  const [value, setValue] = useState<{ id: string; blob: Blob | null; failed: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void fetchTryOnImage(id, controller.signal).then(blob => {
      if (!controller.signal.aborted) setValue({ id, blob, failed: false });
    }, () => {
      if (!controller.signal.aborted) setValue({ id, blob: null, failed: true });
    });
    return () => controller.abort();
  }, [id, revision]);
  const current = value?.id === id ? value : null;
  const url = useObjectUrl(current?.blob ?? null);
  return { url, failed: current?.failed ?? false, retry: () => { setValue(null); setRevision(value => value + 1); } };
}

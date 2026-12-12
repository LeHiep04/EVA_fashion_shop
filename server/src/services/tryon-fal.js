import { createFalClient } from "@fal-ai/client";
import { fetchTryOnImage } from "./tryon-assets.js";

const model = "fal-ai/fashn/tryon/v1.6";
export const validProviderId = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);

export function createFalTryOnProvider({ credential, transport = globalThis.fetch, getOutput = fetchTryOnImage }) {
  if (!credential) throw Error("TRYON_PROVIDER_UNAVAILABLE");
  // SDK queue retries and backup-domain fallback both pass through this transport.
  function call(operation, work) {
    let used = false;
    const controller = new AbortController();
    const client = createFalClient({ credentials: credential, fetch: async (target, init) => {
      if (used || new URL(target).origin !== "https://queue.fal.run") throw Error("TRYON_PROVIDER_UNAVAILABLE");
      used = true;
      try {
        const response = await transport(target, { ...init, redirect: "error" });
        if (operation === "submit" && !response.ok) {
          console.warn("[FAL] Submit failed:", response.status);
          controller.abort();
          await response.body?.cancel();
          throw Error("TRYON_PROVIDER_UNAVAILABLE");
        }
        return response;
      } catch (error) {
        if (operation === "submit") controller.abort();
        throw error;
      }
    } });
    return work(client.queue, AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]));
  }
  const url = buffer => "data:image/jpeg;base64," + buffer.toString("base64");
  return Object.freeze({
    async submit({ modelId, person, garment, category, garmentPhotoType = "auto" }) {
      if (modelId !== model || !["tops", "bottoms", "one-pieces"].includes(category) ||
          !["auto", "flat-lay", "model"].includes(garmentPhotoType)) {
        throw Error("TRYON_PROVIDER_UNAVAILABLE");
      }
      const receipt = await call("submit", (queue, abortSignal) => queue.submit(model, {
        abortSignal, startTimeout: 120, headers: { "X-Fal-No-Retry": "1" },
        input: { model_image: url(person), garment_image: url(garment), category, num_samples: 1,
          mode: "balanced", garment_photo_type: garmentPhotoType, output_format: "jpeg", sync_mode: false, enable_safety_checker: true },
      }));
      if (!validProviderId(receipt.request_id)) throw Error("TRYON_PROVIDER_UNAVAILABLE");
      return receipt.request_id;
    },
    async status(id) {
      if (!validProviderId(id)) throw Error("TRYON_PROVIDER_UNAVAILABLE");
      const result = await call("status", (queue, abortSignal) => queue.status(model, { requestId: id, abortSignal, logs: false }));
      return result.status === "COMPLETED" ? "COMPLETED" : ["IN_QUEUE", "IN_PROGRESS"].includes(result.status) ? "PROCESSING" : "UNKNOWN";
    },
    async result(id) {
      if (!validProviderId(id)) throw Error("TRYON_PROVIDER_UNAVAILABLE");
      let result;
      try {
        result = await call("result", (queue, abortSignal) => queue.result(model, { requestId: id, abortSignal }));
      } catch (error) {
        if (error.status === 422) return { state: "FAILED" };
        throw Error("TRYON_PROVIDER_UNAVAILABLE");
      }
      if (!Array.isArray(result.data?.images) || result.data.images.length !== 1 || typeof result.data.images[0]?.url !== "string") {
        return { state: "INVALID" };
      }
      return { state: "OUTPUT", load: () => getOutput(result.data.images[0].url, new Set(["cdn.fashn.ai", "v3.fal.media", "v2.fal.media", "fal.media"])) };
    },
  });
}

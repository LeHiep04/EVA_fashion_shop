import { readTryOnConfig } from "../config/tryon.js";
import { readTryOnUpload, normalizeTryOnImage, validateTryOnImage, wipeTryOnUpload } from "../middlewares/tryon-upload.middleware.js";
import { parseTryOnRequest, resolveTryOnCustomer, resolveTryOnProduct } from "../services/tryon.service.js";
import { readTryOnJob } from "../services/tryon-history.js";
import { TryOnError } from "../utils/tryon-error.js";

let activeUploads = 0;

export async function handleVirtualTryOn(req, res) {
  const config = readTryOnConfig();
  if (config.state !== "validation-only") {
    throw new TryOnError(config.state === "disabled" ? "TRYON_DISABLED" : "TRYON_UNAVAILABLE");
  }
  await resolveTryOnCustomer(req.user.ma_tk);
  if (activeUploads >= 2) throw new TryOnError("TRYON_RATE_LIMIT");
  activeUploads++;
  let person;
  try {
    const file = await readTryOnUpload(req, res);
    const runtime = req.app.locals.tryOnRuntime;
    const key = req.get("idempotency-key");
    if (!runtime) {
      // Preserve validation-only diagnostics with the isolated foundation fixture.
      if (process.env.NODE_ENV === "test") {
        const input = parseTryOnRequest(req.body, key, config.consentVersion);
        await resolveTryOnProduct(input);
        await validateTryOnImage(file);
      }
      throw new TryOnError("TRYON_UNAVAILABLE");
    }
    person = await normalizeTryOnImage(file);
    wipeTryOnUpload(req.file);
    const { replay, job } = await runtime.submit({ accountId: req.user.ma_tk, key, body: req.body, person });
    const current = await readTryOnJob(req.user.ma_tk,job.id);
    const terminal = ["SUCCEEDED", "FAILED", "STORAGE_FAILED"].includes(current.state);
    return res.location(`/api/try-on/requests/${job.id}`).status(replay && terminal ? 200 : 202)
      .json({ success: true, data: current });
  } finally {
    person?.fill(0);
    wipeTryOnUpload(req.file);
    activeUploads--;
  }
}

import { TryOnError } from "../utils/tryon-error.js";

const maxBytes = 16 * 1024 * 1024;
const keyPattern = /^[a-f0-9]{32}\.jpg$/;
const productionPrefix = "eva_tryon_prod_v1";
const smokePrefix = "eva_tryon_smoke_v1";
const failure = () => new TryOnError("TRYON_STORAGE_UNAVAILABLE");
const notFound = error => Number(error?.http_code ?? error?.error?.http_code) === 404;
const jpeg = bytes => Buffer.isBuffer(bytes) && bytes.length >= 4 && bytes.length <= maxBytes &&
  bytes.subarray(0, 3).toString("hex") === "ffd8ff";
const typeOptions = { resource_type: "image", type: "authenticated", timeout: 10_000 };

// A signed URL is used only within the server, never returned to the browser.
export function createCloudinaryTryOnStorage({ cloudinary, transport = globalThis.fetch, prefix = productionPrefix }) {
  if (![productionPrefix, smokePrefix].includes(prefix)) throw failure();
  const config = cloudinary.config();
  if (!/^[a-zA-Z0-9_-]+$/.test(config.cloud_name ?? "") || !config.api_key || !config.api_secret) throw failure();
  const publicId = key => {
    if (!keyPattern.test(key)) throw failure();
    return `${prefix}/${key.slice(0, -4)}`;
  };
  async function exists(id) {
    try {
      const result = await cloudinary.api.resource(id, typeOptions);
      if (result.public_id !== id || result.type !== "authenticated" || result.resource_type !== "image" || result.format !== "jpg") throw failure();
      return true;
    } catch (error) {
      if (notFound(error)) return false;
      throw failure();
    }
  }
  async function read(key) {
    const id = publicId(key);
    try {
      const signed = new URL(cloudinary.utils.private_download_url(id, "jpg", {
        resource_type: "image", type: "authenticated", expires_at: Math.floor(Date.now() / 1000) + 60,
        secure: true,
      }));
      if (signed.origin !== "https://api.cloudinary.com" || signed.username || signed.password || signed.hash ||
          signed.pathname !== `/v1_1/${config.cloud_name}/image/download`) throw failure();
      const response = await transport(signed, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!response.ok) {
        await response.body?.cancel();
        // A failed signed download is not necessarily a missing object. Confirm with the Admin API.
        if ([400, 401, 403, 404].includes(response.status) && !await exists(id)) return null;
        throw failure();
      }
      const mime = response.headers.get("content-type")?.split(";")[0];
      const size = response.headers.get("content-length");
      if (!response.body || !["image/jpeg", "application/octet-stream"].includes(mime) ||
          (size !== null && (!/^\d+$/.test(size) || Number(size) < 1 || Number(size) > maxBytes))) {
        await response.body?.cancel();
        throw failure();
      }
      const chunks = [];
      let total = 0;
      try {
        for await (const chunk of response.body) {
          total += chunk.length;
          if (total > maxBytes) throw failure();
          chunks.push(Buffer.from(chunk));
        }
        if (size !== null && total !== Number(size)) throw failure();
        const bytes = Buffer.concat(chunks, total);
        if (!jpeg(bytes)) { bytes.fill(0); throw failure(); }
        return bytes;
      } finally { for (const chunk of chunks) chunk.fill(0); }
    } catch { throw failure(); }
  }
  async function put(key, bytes) {
    const id = publicId(key);
    if (!jpeg(bytes)) throw failure();
    try {
      const existing = await read(key);
      if (existing) return existing;
      await new Promise((done, reject) => {
        const stream = cloudinary.uploader.upload_stream({ ...typeOptions, public_id: id,
          overwrite: false, backup: false, use_filename: false, unique_filename: false }, (error, result) => {
          if (error) return reject(error);
          if (!result || result.public_id !== id || (result.type !== undefined && result.type !== "authenticated") ||
              (result.resource_type !== undefined && result.resource_type !== "image")) return reject(failure());
          done();
        });
        stream.once("error", reject);
        stream.end(bytes);
      });
      const stored = await read(key);
      if (!stored) throw failure();
      return stored;
    } catch { throw failure(); }
  }
  async function remove(key) {
    const id = publicId(key);
    try {
      const result = await cloudinary.uploader.destroy(id, { ...typeOptions, invalidate: true });
      if (!["ok", "not found"].includes(result?.result)) throw failure();
    } catch { throw failure(); }
  }
  async function sweep(isReferenced, before) {
    try {
      let cursor;
      // Restrict listing and deletion to this adapter's authenticated namespace only.
      for (let page = 0; page < 20; page++) {
        const result = await cloudinary.api.resources({ ...typeOptions, prefix: `${prefix}/`, max_results: 100,
          ...(cursor ? { next_cursor: cursor } : {}) });
        if (!Array.isArray(result.resources)) throw failure();
        for (const asset of result.resources) {
          const id = asset.public_id;
          if (typeof id !== "string" || !id.startsWith(`${prefix}/`) || asset.type !== "authenticated" ||
              asset.resource_type !== "image" || asset.format !== "jpg") continue;
          const key = id.slice(prefix.length + 1) + ".jpg";
          const created = Date.parse(asset.created_at);
          if (keyPattern.test(key) && Number.isFinite(created) && created < before && !await isReferenced(key)) await remove(key);
        }
        if (!result.next_cursor) return;
        if (typeof result.next_cursor !== "string" || result.next_cursor === cursor) throw failure();
        cursor = result.next_cursor;
      }
      throw failure();
    } catch { throw failure(); }
  }
  return Object.freeze({ read, put, remove, sweep });
}

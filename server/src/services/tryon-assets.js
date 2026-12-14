import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { BlockList, isIPv4 } from "node:net";
import { open, realpath } from "node:fs/promises";
import { relative, resolve, isAbsolute, sep } from "node:path";
import { normalizeTryOnImage } from "../middlewares/tryon-upload.middleware.js";
import { TryOnError } from "../utils/tryon-error.js";

const maxBytes = 5 * 1024 * 1024;
const types = new Set(["image/jpeg", "image/png", "image/webp"]);
const blocked = new BlockList();
// Special-use IPv4 ranges plus multicast and reserved addresses.
for (const [address, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]]) {
  blocked.addSubnet(address, bits);
}

export async function fetchTryOnImage(
  source,
  hosts,
  { resolveHost = lookup, request = get } = {}
) {
  try {
    const url = new URL(source);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.hash ||
      url.hostname.startsWith("[") ||
      (hosts !== null && !hosts.has(url.hostname))
    ) {
      throw Error();
    }
    const signal = AbortSignal.timeout(8000);
    let onAbort;
    const addresses = await Promise.race([isIPv4(url.hostname) ? [{ address: url.hostname, family: 4 }]
      : resolveHost(url.hostname, { family: 4, all: true }),
      new Promise((_, reject) => { onAbort = () => reject(signal.reason); signal.addEventListener("abort", onAbort, { once: true }); })])
      .finally(() => signal.removeEventListener("abort", onAbort));
    signal.throwIfAborted();
    if (!addresses.length || addresses.some(({ address, family }) =>
      family !== 4 || !isIPv4(address) || blocked.check(address))) throw Error();
    const address = addresses[0].address;
    // TLS still validates the original hostname. The vetted address is the only connect target.
    return await new Promise((done, reject) => {
      request(url, { signal, agent: false, family: 4, rejectUnauthorized: true, lookup: (_host, options, cb) => {
        if (options.all) cb(null, [{ address, family: 4 }]); else cb(null, address, 4);
      } }, async response => {
        const mimetype = response.headers["content-type"]?.split(";")[0];
        const declaredLength = response.headers["content-length"];
        if (response.statusCode !== 200 || !types.has(mimetype) || response.headers["content-encoding"] ||
            (declaredLength !== undefined && (!/^\d+$/.test(declaredLength) ||
              Number(declaredLength) === 0 || Number(declaredLength) > maxBytes))) {
          response.destroy();
          return reject(Error());
        }
        const chunks = [];
        let length = 0;
        try {
          for await (const chunk of response) {
            length += chunk.length;
            if (length > maxBytes) throw Error();
            chunks.push(chunk);
          }
          if (!length || (declaredLength !== undefined && length !== Number(declaredLength))) throw Error();
          done({ buffer: Buffer.concat(chunks, length), mimetype });
        } catch {
          response.destroy();
          reject(Error());
        }
        return undefined;
      }).once("error", reject);
    });
  } catch { throw new TryOnError("TRYON_IMAGE_INVALID"); }
}

export function insideDirectory(root, target) {
  const path = relative(root, target);
  return path === "" || (path !== ".." && !path.startsWith(".." + sep) && !isAbsolute(path));
}

async function readCatalogFile(asset, roots) {
  const root = asset.startsWith("/uploads/") ? roots.uploads : roots.catalog;
  const path = asset.startsWith("/uploads/") ? asset.slice(9) : asset.slice(1);
  if (!root || !path || path.split("/").some(part => !/^[\w.-]+$/.test(part) || part === "." || part === "..")) throw Error();
  const base = await realpath(root);
  const target = await realpath(resolve(base, path));
  if (!insideDirectory(base, target)) throw Error();
  const handle = await open(target, "r");
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maxBytes) throw Error();
    const buffer = Buffer.alloc(stat.size + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead !== stat.size) throw Error();
    const format = /\.webp$/i.test(path) ? "webp" : /\.png$/i.test(path) ? "png" : "jpeg";
    return { buffer: buffer.subarray(0, bytesRead), mimetype: "image/" + format };
  } finally { await handle.close(); }
}

export async function readTryOnGarment(asset, roots) {
  try {
    // In production, Vercel hosts client/public separately from Render's server root.
    let source = asset;
    if (roots.catalogOrigin && asset.startsWith("/") && !asset.startsWith("/uploads/")) {
      if (!asset.slice(1).split("/").every(part => /^[\w.-]+$/.test(part) && part !== "." && part !== "..")) throw Error();
      source = new URL(asset, roots.catalogOrigin).href;
    }
    const file =
      source.startsWith("/") && !source.startsWith("//")
        ? await readCatalogFile(source, roots)
        : await fetchTryOnImage(source, source === asset ? null : new Set([new URL(roots.catalogOrigin).hostname]));

    try {
      return await normalizeTryOnImage(file);
    } finally {
      file.buffer.fill(0);
    }
  } catch {
    throw new TryOnError("TRYON_PRODUCT_UNSUPPORTED");
  }
}

import { constants } from "node:fs";
import { mkdir, realpath, open, link, lstat, unlink, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { insideDirectory } from "./tryon-assets.js";
import { TryOnError } from "../utils/tryon-error.js";

const maxBytes = 16 * 1024 * 1024;
const objectName = /^[a-f0-9]{32}\.jpg$/;
const temporaryName = /^\.tmp-[a-f0-9-]{36}$/;
const missing = error => error.code === "ENOENT";

export async function createPrivateTryOnStorage(directory, { boundary, publicRoots }) {
  const root = resolve(directory);
  const safeRoot = await realpath(boundary);
  if (root === safeRoot || !insideDirectory(safeRoot, root) || publicRoots.some(path => insideDirectory(resolve(path), root))) {
    throw new TryOnError("TRYON_UNAVAILABLE");
  }
  // Only a single child is created so a symlink in a supplied parent cannot redirect creation.
  const parent = await realpath(resolve(root, ".."));
  if (!insideDirectory(safeRoot, parent) || publicRoots.some(path => insideDirectory(resolve(path), parent))) {
    throw new TryOnError("TRYON_UNAVAILABLE");
  }
  await mkdir(root, { mode: 0o700 }).catch(error => { if (error.code !== "EEXIST") throw error; });
  const stat = await lstat(root);
  if (!stat.isDirectory() || stat.isSymbolicLink() || await realpath(root) !== root ||
      (process.platform !== "win32" && (stat.mode & 0o077) !== 0)) throw new TryOnError("TRYON_UNAVAILABLE");

  const target = key => {
    if (!objectName.test(key)) throw new TryOnError("TRYON_UNAVAILABLE");
    return join(root, key);
  };
  async function read(key) {
    const path = target(key);
    try {
      const before = await lstat(path);
      if (!before.isFile() || before.isSymbolicLink() || await realpath(path) !== path) throw Error();
      const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.ino !== before.ino || info.dev !== before.dev || info.size < 1 || info.size > maxBytes) throw Error();
        const buffer = Buffer.alloc(info.size);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        if (bytesRead !== buffer.length) throw Error();
        return buffer;
      } finally { await handle.close(); }
    } catch (error) {
      if (missing(error)) return null;
      throw new TryOnError("TRYON_STORAGE_UNAVAILABLE");
    }
  }
  async function remove(key) {
    await unlink(target(key)).catch(error => { if (!missing(error)) throw error; });
  }
  return Object.freeze({
    read, remove,
    async put(key, bytes) {
      const path = target(key);
      if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > maxBytes) throw new TryOnError("TRYON_STORAGE_UNAVAILABLE");
      const temp = join(root, ".tmp-" + randomUUID());
      try {
        const handle = await open(temp, "wx", 0o600);
        try { await handle.writeFile(bytes); await handle.sync(); }
        finally { await handle.close(); }
        try { await link(temp, path); } catch (error) { if (error.code !== "EEXIST") throw error; }
        // Read the winning immutable object, including on crash recovery after PUT.
        const stored = await read(key);
        if (!stored) throw Error();
        return stored;
      } catch { throw new TryOnError("TRYON_STORAGE_UNAVAILABLE"); }
      finally { await unlink(temp).catch(() => {}); }
    },
    async sweep(isReferenced, before) {
      const entries = await readdir(root, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || (!objectName.test(entry.name) && !temporaryName.test(entry.name))) continue;
        const path = join(root, entry.name);
        const info = await lstat(path).catch(error => { if (missing(error)) return null; throw error; });
        if (!info || info.mtimeMs >= before) continue;
        if (temporaryName.test(entry.name) || !await isReferenced(entry.name)) {
          await unlink(path).catch(error => { if (!missing(error)) throw error; });
        }
      }
    },
  });
}

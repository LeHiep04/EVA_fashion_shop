import { realpath, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import db from "../config/database.js";
import { createTryOnLifecycle } from "./tryon-lifecycle.js";
import { createFalTryOnProvider } from "./tryon-fal.js";
import { createPrivateTryOnStorage } from "./tryon-storage.js";
import { createCloudinaryTryOnStorage } from "./tryon-cloudinary-storage.js";
import { cleanTryOnHistory, purgeTryOnMetadata } from "./tryon-history.js";

const workspace = fileURLToPath(new URL("../../../", import.meta.url));
const roots = { uploads: resolve(workspace,"server/uploads"), catalog: resolve(workspace,"client/public") };

export async function createLocalTryOnRuntime() {
  if (process.env.NODE_ENV !== "development" || process.env.TRYON_PROVIDER_MODE !== "live" ||
      process.env.TRYON_LIVE_RUNTIME_ENABLED !== "true" ||
      !process.env.TRYON_PRIVATE_STORAGE_DIR || !/^\S+$/.test(process.env.FAL_KEY ?? "")) return null;
  const boundary = resolve(workspace,"backup");
  await mkdir(boundary, { recursive: true });
  const storage = await createPrivateTryOnStorage(process.env.TRYON_PRIVATE_STORAGE_DIR,
    { boundary, publicRoots: Object.values(roots) });
  return createTryOnLifecycle({ provider: createFalTryOnProvider({credential:process.env.FAL_KEY}), storage, roots, scope:"FAL_LIVE" });
}

// Production is explicitly opt-in; retain the runtime for deletion/reconciliation even when admission is disabled.
export async function createConfiguredTryOnRuntime() {
  if (process.env.NODE_ENV !== "production") return createLocalTryOnRuntime();
  if (process.env.TRYON_LIVE_RUNTIME_ENABLED !== "true" || process.env.TRYON_PROVIDER_MODE !== "live" ||
      process.env.TRYON_STORAGE_BACKEND !== "cloudinary" || !/^\S+$/.test(process.env.FAL_KEY ?? "") ||
      !/^[a-f0-9]{64}$/i.test(process.env.TRYON_FINGERPRINT_SECRET ?? "")) return null;
  const { default: cloudinary } = await import("../config/cloudinary.js");
  const storage = createCloudinaryTryOnStorage({ cloudinary });
  return createTryOnLifecycle({ provider: createFalTryOnProvider({ credential: process.env.FAL_KEY }), storage,
    roots: { ...roots, catalogOrigin: "https://eva-fashion-shop.vercel.app" }, scope: "FAL_LIVE" });
}

export async function createIsolatedTryOnRuntime({ provider, storage, roots: fixtureRoots, witness, pool = db }) {
  const schema = process.env.DB_NAME;
  if (process.env.NODE_ENV !== "test" || process.env.TRYON_PROVIDER_MODE !== "mock" || process.env.DB_HOST !== "127.0.0.1" ||
      !/^eva_tryon_[a-f0-9]{32}$/.test(schema ?? "") || !/^[a-f0-9]{32}$/.test(witness.marker)) throw Error("TRYON_UNAVAILABLE");
  const [[server]] = await pool.query("SELECT @@server_uuid uuid, @@port port, @@datadir dir, DATABASE() db");
  if (server.uuid !== witness.uuid || server.port !== witness.port || server.port === 3306 || server.db !== schema ||
      await realpath(server.dir) !== await realpath(witness.datadir)) throw Error("TRYON_UNAVAILABLE");
  const [[row]] = await pool.query(`SELECT LOWER(HEX(token)) token FROM ${schema}_guard.identity`);
  if (row?.token !== witness.marker) throw Error("TRYON_UNAVAILABLE");
  return createTryOnLifecycle({ provider, storage, roots: fixtureRoots, scope: "MOCK", pool });
}

export function startTryOnWorker(runtime, pool = db) {
  if (!runtime) return async () => {};
  let active, lastPurge = 0;
  const tick = () => {
    if (active) return;
    active = (async () => {
      await runtime.reconcile();
      await cleanTryOnHistory(runtime.storage,pool,runtime.scope);
      if (Date.now() - lastPurge >= 300_000) {
        lastPurge = Date.now();
        await purgeTryOnMetadata(runtime.storage,pool,runtime.scope);
      }
    })().catch(() => console.warn("TRYON_WORKER_CYCLE_FAILED")).finally(() => { active = undefined; });
  };
  const timer = setInterval(tick, 1500);
  timer.unref();
  tick();
  return async () => { clearInterval(timer); await active; };
}

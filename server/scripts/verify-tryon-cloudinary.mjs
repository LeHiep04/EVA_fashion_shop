import "dotenv/config";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import cloudinary from "../src/config/cloudinary.js";
import { createCloudinaryTryOnStorage } from "../src/services/tryon-cloudinary-storage.js";

// Synthetic image only. No DB, customer data or FAL request. Run against the intended cloud account.
const prefix = "eva_tryon_smoke_v1";
const key = randomBytes(16).toString("hex") + ".jpg";
const id = `${prefix}/${key.slice(0, -4)}`;
const storage = createCloudinaryTryOnStorage({ cloudinary, prefix });
const first = await sharp({ create: { width: 16, height: 16, channels: 3, background: "red" } }).jpeg().toBuffer();
const second = await sharp({ create: { width: 16, height: 16, channels: 3, background: "blue" } }).jpeg().toBuffer();
let failed = false;
try {
  assert.equal(await storage.read(key), null);
  console.log("PASS missing object");
  const saved = await storage.put(key, first);
  assert.deepEqual(saved, first);
  assert.deepEqual(await storage.read(key), first);
  assert.deepEqual(await storage.put(key, second), first);
  console.log("PASS authenticated read and immutable write");
  for (const type of ["authenticated", "upload"]) {
    const url = cloudinary.url(id, { secure: true, type, resource_type: "image", format: "jpg", sign_url: false });
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(8000) });
    await response.body?.cancel();
    assert.ok([401, 403, 404].includes(response.status), `Unsigned ${type} URL was not denied`);
  }
  console.log("PASS unsigned URLs denied");
  await storage.remove(key);
  assert.equal(await storage.read(key), null);
  await storage.remove(key);
  console.log("PASS deletion and idempotent deletion");
} catch {
  failed = true;
  console.error("FAIL Cloudinary storage smoke test. Do not enable Try-On.");
} finally {
  first.fill(0); second.fill(0);
  try { await storage.remove(key); }
  catch { failed = true; console.error("FAIL cleanup; delete synthetic smoke asset manually:", id); }
}
if (failed) process.exitCode = 1;

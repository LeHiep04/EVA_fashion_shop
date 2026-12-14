import assert from "node:assert/strict";
import { test } from "node:test";
import express from "express";
import sharp from "sharp";
import upload, { createImageUpload, normalizeCatalogImage, maxImageBytes } from "../src/middlewares/upload.middleware.js";

const pixel = { create: { width: 12, height: 12, channels: 4, background: { r: 100, g: 20, b: 50, alpha: 0.5 } } };
const png = await sharp(pixel).png().toBuffer();
const jpeg = await sharp(pixel).jpeg().withMetadata({ orientation: 1 }).toBuffer();
const webp = await sharp(pixel).webp().toBuffer();
const asFile = (buffer, mimetype) => ({ buffer, mimetype, size: buffer.length });

test("normalize real JPG PNG WebP; retain alpha; strip metadata", async () => {
  for (const [bytes, mime, format] of [[jpeg, "image/jpeg", "jpeg"], [png, "image/png", "png"], [webp, "image/webp", "webp"]]) {
    const result = await normalizeCatalogImage(asFile(bytes, mime));
    const metadata = await sharp(result.buffer).metadata();
    assert.equal(metadata.format, format);
    assert.equal(metadata.exif, undefined);
    assert.equal(metadata.icc, undefined);
    if (format !== "jpeg") assert.equal(metadata.hasAlpha, true);
    assert.equal(result.size, result.buffer.length);
  }
});

test("reject spoofed MIME, text, truncated JPEG, oversized input and excessive pixels", async () => {
  for (const file of [asFile(png, "image/jpeg"), asFile(Buffer.from("not image"), "image/png"), asFile(jpeg.subarray(0, 20), "image/jpeg"), asFile(Buffer.alloc(maxImageBytes + 1), "image/jpeg")]) {
    await assert.rejects(normalizeCatalogImage(file));
  }
  const huge = await sharp({ create: { width: 4000, height: 4000, channels: 3, background: "red" } }).png().toBuffer();
  await assert.rejects(normalizeCatalogImage(asFile(huge, "image/png")), { status: 400 });
});

test("HTTP middleware preserves array, single, named fields, empty multipart, and rejects invalid uploads", async () => {
  const app = express();
  const done = (req, res) => res.json({ files: req.file ? 1 : Array.isArray(req.files) ? req.files.length : Object.values(req.files ?? {}).flat().length });
  app.post("/array", upload.array("images", 10), done);
  app.post("/single", createImageUpload({ files: 1, fields: 7 }).single("image"), done);
  app.post("/fields", createImageUpload({ files: 2, fields: 5 }).fields([{ name: "front_image", maxCount: 1 }, { name: "side_image", maxCount: 1 }]), done);
  app.use((err, _req, res, _next) => res.status(err.status ?? 500).json({ error: true }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function send(path, entries) {
    const form = new FormData();
    for (const [name, data, mime] of entries) form.append(name, new Blob([data], { type: mime }), "image.png");
    form.append("label", "fixture");
    return fetch(base + path, { method: "POST", body: form });
  }
  try {
    for (const [path, entries, count] of [["/array", [["images", png, "image/png"], ["images", jpeg, "image/jpeg"]], 2], ["/single", [["image", png, "image/png"]], 1], ["/fields", [["front_image", png, "image/png"], ["side_image", webp, "image/webp"]], 2], ["/array", [], 0]]) {
      const response = await send(path, entries);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).files, count);
    }
    assert.equal((await send("/single", [["image", png, "image/jpeg"]])).status, 400);
    assert.equal((await send("/single", [["image", Buffer.alloc(maxImageBytes + 1), "image/png"]])).status, 413);
    // Five bounded files exceed the aggregate limit before image decoding.
    const large = Buffer.alloc(maxImageBytes - 1);
    assert.equal((await send("/array", Array.from({ length: 5 }, () => ["images", large, "image/png"]))).status, 413);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

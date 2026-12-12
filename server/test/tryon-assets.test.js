import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { test } from "node:test";
import sharp from "sharp";
import { normalizeTryOnImage } from "../src/middlewares/tryon-upload.middleware.js";
import { fetchTryOnImage } from "../src/services/tryon-assets.js";
import { createFalTryOnProvider } from "../src/services/tryon-fal.js";

const source = "https://catalog.example.invalid/item.jpg";
const address = "8.8.8.8";
const resolveHost = async () => [{ address, family: 4 }];
const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: "red" } }).jpeg().toBuffer();
const invalid = { code: "TRYON_IMAGE_INVALID" };

function responseFor({ statusCode = 200, headers = { "content-type": "image/jpeg" }, chunks = [image] } = {}) {
  return (_url, _options, receive) => {
    const response = Object.assign(Readable.from(chunks), { statusCode, headers });
    queueMicrotask(() => receive(response));
    return new EventEmitter();
  };
}

test("public catalog HTTPS pins the vetted IPv4 address and retains the original TLS host", async () => {
  let resolutions = 0;
  const file = await fetchTryOnImage(source, null, {
    resolveHost: async (hostname, options) => {
      assert.equal(hostname, "catalog.example.invalid");
      assert.deepEqual(options, { family: 4, all: true });
      resolutions++;
      return resolveHost();
    },
    request: (url, options, receive) => {
      assert.equal(url.hostname, "catalog.example.invalid");
      assert.equal(options.rejectUnauthorized, true);
      assert.equal(options.agent, false);
      options.lookup(url.hostname, { all: true }, (error, addresses) => {
        assert.ifError(error);
        assert.deepEqual(addresses, [{ address, family: 4 }]);
      });
      options.lookup(url.hostname, {}, (error, pinned, family) => {
        assert.ifError(error);
        assert.deepEqual([pinned, family], [address, 4]);
      });
      return responseFor()(url, options, receive);
    },
  });
  assert.equal(resolutions, 1);
  assert.deepEqual(file.buffer, image);
  assert.ok((await normalizeTryOnImage(file)).length);
});

test("rejects disallowed URL forms and private or reserved DNS responses before HTTPS", async () => {
  const request = () => assert.fail("HTTPS must not be attempted");
  for (const url of [
    source.replace("https:", "http:"),
    "https://user@catalog.example.invalid/item.jpg",
    "https://catalog.example.invalid:8443/item.jpg",
    source + "#fragment",
    "https://127.0.0.1/item.jpg",
    "https://[::1]/item.jpg",
  ]) {
    await assert.rejects(fetchTryOnImage(url, null, { resolveHost, request }), invalid);
  }
  for (const record of [
    { address: "10.0.0.1", family: 4 },
    { address: "100.64.0.1", family: 4 },
    { address: "169.254.0.1", family: 4 },
    { address: "192.168.0.1", family: 4 },
    { address: "192.0.2.1", family: 4 },
    { address: "198.18.0.1", family: 4 },
    { address: "224.0.0.1", family: 4 },
    { address: "240.0.0.1", family: 4 },
    { address: "::1", family: 6 },
    { address: "::1", family: 4 },
  ]) {
    const mixed = async () => [...await resolveHost(), record];
    await assert.rejects(fetchTryOnImage(source, null, { resolveHost: mixed, request }), invalid);
  }
});

test("rejects redirects, unsupported MIME, compressed responses and oversized or incomplete bodies", async () => {
  const mime = { "content-type": "image/jpeg" };
  for (const response of [
    { statusCode: 302, headers: { ...mime, location: source } },
    { headers: { "content-type": "text/html" } },
    { headers: { ...mime, "content-encoding": "gzip" } },
    { headers: { ...mime, "content-length": String(5 * 1024 * 1024 + 1) } },
    { headers: { ...mime, "content-length": String(image.length + 1) } },
    { chunks: [Buffer.alloc(5 * 1024 * 1024), Buffer.from([0])] },
    { chunks: [] },
  ]) {
    const request = responseFor(response);
    await assert.rejects(fetchTryOnImage(source, null, { resolveHost, request }), invalid);
  }
  const mislabeled = await fetchTryOnImage(source, null, {
    resolveHost,
    request: responseFor({ chunks: [Buffer.from("fixture")] }),
  });
  await assert.rejects(normalizeTryOnImage(mislabeled), { code: "TRYON_IMAGE_FORMAT" });
});

test("one 8-second deadline covers stalled DNS and stalled HTTPS", async t => {
  const timeout = AbortSignal.timeout;
  const spy = t.mock.method(AbortSignal, "timeout", ms => timeout.call(AbortSignal, ms === 8000 ? 25 : ms));
  const hold = setInterval(() => {}, 1000);
  try {
    const dns = fetchTryOnImage(source, null, {
      resolveHost: () => new Promise(() => {}),
      request: () => assert.fail("DNS never completed"),
    });
    const https = fetchTryOnImage(source, null, {
      resolveHost,
      request: (_url, { signal }, receive) => {
        const response = Object.assign(new Readable({ read() {} }), {
          statusCode: 200, headers: { "content-type": "image/jpeg" },
        });
        signal.addEventListener("abort", () => response.destroy(signal.reason), { once: true });
        queueMicrotask(() => receive(response));
        return new EventEmitter();
      },
    });
    await Promise.all([assert.rejects(dns, invalid), assert.rejects(https, invalid)]);
    assert.deepEqual(spy.mock.calls.map(call => call.arguments[0]), [8000, 8000]);
  } finally {
    clearInterval(hold);
  }
});

test("the FAL result downloader still rejects public hosts outside its allowlist", async () => {
  const provider = createFalTryOnProvider({
    credential: "test-only",
    transport: async () => Response.json({ images: [{ url: source }] }),
    getOutput: (url, hosts) => fetchTryOnImage(url, hosts, {
      resolveHost: () => assert.fail("Host allowlist must run before DNS"),
      request: () => assert.fail("HTTPS must not be attempted"),
    }),
  });
  const result = await provider.result("fixture");
  assert.equal(result.state, "OUTPUT");
  await assert.rejects(result.load(), invalid);
});

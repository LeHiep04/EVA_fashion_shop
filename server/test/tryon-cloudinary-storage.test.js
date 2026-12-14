import { test } from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { createCloudinaryTryOnStorage } from "../src/services/tryon-cloudinary-storage.js";

const key = "a".repeat(32) + ".jpg";
const id = "eva_tryon_prod_v1/" + key.slice(0, -4);
const jpeg = Buffer.from([255,216,255,224,1,2,255,217]);
function fixture() {
  const objects = new Map();
  const removed = [];
  const cloudinary = {
    config: () => ({ cloud_name: "fixture", api_key: "fixture", api_secret: "fixture" }),
    utils: { private_download_url: (name, format, opts) => {
      assert.equal(format,"jpg"); assert.equal(opts.type,"authenticated");
      return `https://api.cloudinary.com/v1_1/fixture/image/download?id=${name}`;
    } },
    api: {
      resource: async name => {
        if (!objects.has(name)) throw {http_code:404};
        return {public_id:name,type:"authenticated",resource_type:"image",format:"jpg"};
      },
      resources: async opts => {
        assert.equal(opts.prefix,"eva_tryon_prod_v1/"); assert.equal(opts.type,"authenticated");
        return {resources:[...objects.keys()].map(public_id=>({public_id,type:"authenticated",resource_type:"image",format:"jpg",created_at:"2020-01-01T00:00:00Z"}))};
      },
    },
    uploader: {
      upload_stream: (opts, cb) => {
        assert.equal(opts.overwrite,false); assert.equal(opts.backup,false); assert.equal(opts.type,"authenticated");
        return new Writable({write(chunk,enc,done){if(!objects.has(opts.public_id))objects.set(opts.public_id,Buffer.from(chunk));done();}, final(done){cb(null,{public_id:opts.public_id,type:"authenticated",resource_type:"image"});done();}});
      },
      destroy: async (name,opts) => { assert.equal(opts.type,"authenticated"); removed.push(name); return {result:objects.delete(name)?"ok":"not found"}; },
    },
  };
  const transport = async url => {
    const bytes = objects.get(url.searchParams.get("id"));
    return bytes ? new Response(bytes,{headers:{"content-type":"image/jpeg","content-length":String(bytes.length)}}) : new Response(null,{status:404});
  };
  return {cloudinary,transport,objects,removed,storage:createCloudinaryTryOnStorage({cloudinary,transport})};
}
test("authenticated storage: missing, immutable put, read and delete",async()=>{
  const {storage}=fixture(); assert.equal(await storage.read(key),null);
  assert.deepEqual(await storage.put(key,jpeg),jpeg);
  assert.deepEqual(await storage.put(key,Buffer.from([...jpeg,42])),jpeg);
  await storage.remove(key); await storage.remove(key); assert.equal(await storage.read(key),null);
});
test("reject invalid keys, signed URL host, wrong MIME and truncated data",async()=>{
  const {storage,cloudinary}=fixture();
  await assert.rejects(storage.read("../other.jpg"),{code:"TRYON_STORAGE_UNAVAILABLE"});
  cloudinary.utils.private_download_url=()=>"https://example.invalid/";
  await assert.rejects(storage.read(key),{code:"TRYON_STORAGE_UNAVAILABLE"});
  const f=fixture();
  for(const headers of [{"content-type":"text/html"},{"content-type":"image/jpeg","content-length":"100"}]){
    const s=createCloudinaryTryOnStorage({cloudinary:f.cloudinary,transport:async()=>new Response(jpeg,{headers})});
    await assert.rejects(s.read(key),{code:"TRYON_STORAGE_UNAVAILABLE"});
  }
});
test("signed download auth failure is not a missing image if Admin API confirms it exists",async()=>{
  const f=fixture(); f.objects.set(id,jpeg);
  const s=createCloudinaryTryOnStorage({cloudinary:f.cloudinary,transport:async()=>new Response(null,{status:401})});
  await assert.rejects(s.read(key),{code:"TRYON_STORAGE_UNAVAILABLE"});
});
test("sweep protects referenced and unrelated objects",async()=>{
  const f=fixture(); const other="other/"+"b".repeat(32); f.objects.set(id,jpeg); f.objects.set(other,jpeg);
  await f.storage.sweep(async()=>true,Date.now()); assert.equal(f.removed.length,0);
  await f.storage.sweep(async()=>false,Date.now()); assert.deepEqual(f.removed,[id]); assert.equal(f.objects.has(other),true);
});

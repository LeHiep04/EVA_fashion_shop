import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import db from "../config/database.js";
import { readTryOnConfig } from "../config/tryon.js";
import { TryOnError } from "../utils/tryon-error.js";
import { parseTryOnRequest, resolveTryOnCustomer, resolveTryOnProduct } from "./tryon.service.js";

const zeroId = Buffer.alloc(16);
const version = 1;
const limits = { customer: 3, global: 20, customerSlots: 1, globalSlots: 2 };
export const uint64 = "CAST(CAST(? AS DECIMAL(20,0)) AS UNSIGNED)";
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const binaryId = id => Buffer.from(id.replaceAll("-", ""), "hex");
export const utcIso = sql => sql.replace(" ", "T") + "Z";
const beforeDispatch = `loai='REQUEST' AND trang_thai='RESERVED' AND quota='HELD' AND tinh_phi='NOT_SENT' AND giu_slot=1
  AND ma_dispatch IS NULL AND cho_phep_gui_luc IS NULL AND provider_request_id IS NULL AND provider_xong_luc IS NULL`;

export const jobIdOf = id => id.toString("hex").replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5");
export function publicJob(row) {
  const id = jobIdOf(row.ma_luot);
  return { id, state: row.trang_thai, quotaState: row.quota, quotaDay: row.day,
    createdAt: utcIso(row.created), updatedAt: utcIso(row.updated),
    pollAfterMs: ["RESERVED", "SUBMITTING", "PROCESSING", "UNKNOWN", "STORING"].includes(row.trang_thai) ? 2000 : null,
    errorCode: row.trang_thai === "UNKNOWN" ? "TRYON_RESULT_PENDING_VERIFICATION" : row.ma_loi,
    historyId: row.historyVisible ? id : null };
}

export const projection = `ma_luot, trang_thai, quota, ma_loi, DATE_FORMAT(ngay_quota,'%Y-%m-%d') day,
  DATE_FORMAT(tao_luc,'%Y-%m-%d %H:%i:%s.%f') created, DATE_FORMAT(cap_nhat_luc,'%Y-%m-%d %H:%i:%s.%f') updated`;

async function findRequest(connection, owner, key) {
  const [[row]] = await connection.execute(`SELECT ${projection}, dau_vet, phien_ban_dau_vet, model_id, category, provider_scope
    FROM luot_su_dung_thu_do WHERE loai='REQUEST' AND ma_kh=${uint64} AND khoa_yeu_cau=?`, [owner, key]);
  return row;
}

function fingerprint(secret, owner, input, consent, imageDigest, server) {
  // Keep the resolved image identifier in the first 8 bytes, authenticated by the 192-bit tag.
  const imageId = Buffer.alloc(8);
  imageId.writeBigUInt64BE(BigInt(server.imageId));
  const fields = ["eva-tryon", version, owner, input.productId, input.variantId ?? null,
    input.productImageId ?? null, server.imageId, consent, server.modelId, server.category, server.scope, 1];
  if (
    input.requestedCategory !== undefined ||
    input.garmentPhotoType !== undefined
  ) {
    fields.push(
      "tryon-options",
      input.requestedCategory ?? null,
      input.garmentPhotoType ?? null
    );
  }
  const mac = createHmac("sha256", secret).update(JSON.stringify(fields)).update("\0").update(imageDigest).digest();
  return Buffer.concat([imageId, mac.subarray(0, 24)]);
}

async function readClock(connection) {
  const [[clock]] = await connection.query(`SELECT DATE_FORMAT(UTC_TIMESTAMP(6),'%Y-%m-%d %H:%i:%s.%f') nowUtc,
    DATE_FORMAT(UTC_TIMESTAMP(6) + INTERVAL 7 HOUR,'%Y-%m-%d') day`);
  return clock;
}

async function checkSentinel(connection, lock) {
  const [[row]] = await connection.execute(`SELECT loai, trang_thai, ma_kh, ma_sp, quota, giu_slot
    FROM luot_su_dung_thu_do WHERE ma_luot=? ${lock ? "FOR UPDATE" : ""}`, [zeroId]);
  if (row?.loai !== "LOCK" || row.trang_thai !== "LOCK" || row.ma_kh !== null ||
      row.ma_sp !== null || row.quota !== null || row.giu_slot !== 0) throw new TryOnError("TRYON_UNAVAILABLE");
}

async function counts(connection, day, owner) {
  const [[row]] = await connection.execute(`SELECT
    (SELECT COUNT(*) FROM luot_su_dung_thu_do WHERE loai='REQUEST' AND ngay_quota=? AND quota='HELD') globalHeld,
    (SELECT COUNT(*) FROM luot_su_dung_thu_do WHERE loai='REQUEST' AND ngay_quota=? AND quota='COUNTED') globalCounted,
    (SELECT COUNT(*) FROM luot_su_dung_thu_do WHERE loai='REQUEST' AND ma_kh=${uint64} AND ngay_quota=? AND quota='HELD') customerHeld,
    (SELECT COUNT(*) FROM luot_su_dung_thu_do WHERE loai='REQUEST' AND ma_kh=${uint64} AND ngay_quota=? AND quota='COUNTED') customerCounted,
    (SELECT COUNT(*) FROM luot_su_dung_thu_do WHERE loai='REQUEST' AND giu_slot=1) globalSlots,
    (SELECT COUNT(*) FROM luot_su_dung_thu_do WHERE loai='REQUEST' AND giu_slot=1 AND ma_kh=${uint64}) customerSlots`,
  [day, day, owner, day, owner, day, owner]);
  return Object.fromEntries(Object.entries(row).map(([key, count]) => [key, Number(count)]));
}

export async function withSentinel(pool, work, { admission = false } = {}) {
  let connection, committing = false;
  try {
    connection = await pool.getConnection();
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();
    await checkSentinel(connection, true);
    const result = await work(connection, await readClock(connection));
    committing = true;
    await connection.commit();
    return result;
  } catch (error) {
    if (connection) {
      try { await connection.rollback(); } catch { connection.destroy(); connection = undefined; }
    }
    if (error instanceof TryOnError) throw error;
    throw new TryOnError(committing && admission ? "TRYON_ADMISSION_UNKNOWN" : "TRYON_UNAVAILABLE");
  } finally {
    connection?.release();
  }
}

function assertAvailable(usage) {
  if (usage.globalHeld + usage.globalCounted >= limits.global) throw new TryOnError("TRYON_DAILY_GLOBAL_LIMIT");
  if (usage.customerHeld + usage.customerCounted >= limits.customer) throw new TryOnError("TRYON_DAILY_CUSTOMER_LIMIT");
  if (usage.globalSlots >= limits.globalSlots) throw new TryOnError("TRYON_GLOBAL_BUSY");
  if (usage.customerSlots >= limits.customerSlots) throw new TryOnError("TRYON_CUSTOMER_BUSY");
}

// Call with a validated image re-encoded by the trusted server pipeline. Never wire this directly to HTTP.
export async function reserveTryOn({ accountId, body, key, normalizedImage }, pool = db) {
  const config = readTryOnConfig();
  const secret = process.env.TRYON_FINGERPRINT_SECRET;
  if (config.state !== "validation-only" || !/^[a-f0-9]{64}$/i.test(secret ?? "")) {
    throw new TryOnError("TRYON_UNAVAILABLE");
  }
  if (!Buffer.isBuffer(normalizedImage) || !normalizedImage.length || normalizedImage.length > 16 * 1024 * 1024) {
    throw new TryOnError("TRYON_IMAGE_INVALID");
  }
  // HMAC the image outside the lock. The outer domain binds the digest to owner and pinned inputs.
  const keyBytes = Buffer.from(secret, "hex");
  const imageDigest = createHmac("sha256", keyBytes).update("eva-tryon-image-v1\0").update(normalizedImage).digest();
  return withSentinel(pool, async (connection, clock) => {
    if (!/^[A-Za-z0-9._-]{1,32}$/.test(body?.consentVersion ?? "")) throw new TryOnError("TRYON_REQUEST_INVALID");
    const input = parseTryOnRequest(body, key, body.consentVersion, Date.parse(utcIso(clock.nowUtc)));
    const owner = await resolveTryOnCustomer(accountId, connection, true);
    const requestKey = binaryId(key);
    const prior = await findRequest(connection, owner, requestKey);
    if (prior) {
      if (prior.phien_ban_dau_vet !== version || prior.dau_vet?.length !== 32) throw new TryOnError("TRYON_UNAVAILABLE");
      const candidate = fingerprint(keyBytes, owner, input, body.consentVersion, imageDigest, {
        imageId: String(prior.dau_vet.readBigUInt64BE()), modelId: prior.model_id, category: prior.category, scope: prior.provider_scope,
      });
      if (!timingSafeEqual(prior.dau_vet, candidate)) throw new TryOnError("TRYON_KEY_CONFLICT");
      return { replay: true, job: publicJob(prior) };
    }
    if (body.consentVersion !== config.consentVersion) throw new TryOnError("TRYON_CONSENT_OUTDATED");
    const product = await resolveTryOnProduct(input, connection, true);
    const scope = process.env.TRYON_PROVIDER_MODE === "mock" ? "MOCK" : "FAL_LIVE";
    const digest = fingerprint(keyBytes, owner, input, body.consentVersion, imageDigest, { ...product, modelId: config.modelId, scope });
    assertAvailable(await counts(connection, clock.day, owner));
    const id = binaryId(randomUUID());
    await connection.execute(`INSERT INTO luot_su_dung_thu_do
      (ma_luot,loai,ma_kh,ma_sp,khoa_yeu_cau,dau_vet,phien_ban_dau_vet,phien_ban_dong_y,model_id,category,
       provider_scope,ngay_quota,trang_thai,quota,tinh_phi,giu_slot,uoc_tinh_usd,giu_cho_den,tao_luc,cap_nhat_luc)
      VALUES (?,'REQUEST',${uint64},${uint64},?,?,?,?,?,?,?,?,'RESERVED','HELD','NOT_SENT',1,?,
        CAST(? AS DATETIME(6)) + INTERVAL 120 SECOND,?,?)`,
    [id, owner, input.productId, requestKey, digest, version, body.consentVersion, config.modelId, product.category, scope,
      clock.day, scope === "MOCK" ? "0.000000" : "0.075000", clock.nowUtc, clock.nowUtc, clock.nowUtc]);
    return { replay: false, job: publicJob(await findRequest(connection, owner, requestKey)), catalog: { ...product, ...input }, scope };
  }, { admission: true });
}

export async function readTryOnQuota(accountId, pool = db, admissionReady = false) {
  if (readTryOnConfig().state === "unavailable") throw new TryOnError("TRYON_UNAVAILABLE");
  const connection = await pool.getConnection();
  try {
    const owner = await resolveTryOnCustomer(accountId, connection);
    await checkSentinel(connection, false);
    const { day } = await readClock(connection);
    const usage = await counts(connection, day, owner);
    const quota = (limit, held, counted) => ({ limit, held, counted, remaining: Math.max(0, limit - held - counted) });
    const resetAt = new Date(Date.parse(day + "T00:00:00+07:00") + 86_400_000).toISOString();
    return { quotaDay: day, resetsAt: resetAt,
      customer: quota(limits.customer, usage.customerHeld, usage.customerCounted),
      global: quota(limits.global, usage.globalHeld, usage.globalCounted),
      customerBusy: usage.customerSlots >= limits.customerSlots, globalBusy: usage.globalSlots >= limits.globalSlots,
      canSubmit: admissionReady && readTryOnConfig().state === "validation-only" &&
        usage.customerHeld + usage.customerCounted < limits.customer && usage.globalHeld + usage.globalCounted < limits.global &&
        usage.customerSlots < limits.customerSlots && usage.globalSlots < limits.globalSlots };
  } finally {
    connection.release();
  }
}

export async function authorizeTryOnDispatch({ jobId, accountId, catalog, scope, modelId }, pool = db) {
  if (!uuid.test(jobId) || !["MOCK", "FAL_LIVE"].includes(scope)) throw new TryOnError("TRYON_UNAVAILABLE");
  return withSentinel(pool, async (connection, clock) => {
    const owner = await resolveTryOnCustomer(accountId, connection, true);
    const current = await resolveTryOnProduct({ ...catalog, productImageId: catalog.imageId }, connection, true);
    if (
      current.category !== catalog.category ||
      current.catalogCategory !== catalog.catalogCategory ||
      current.asset !== catalog.asset ||
      current.imageId !== catalog.imageId
    ) {
      throw new TryOnError("TRYON_PRODUCT_UNSUPPORTED");
    }
    const token = binaryId(randomUUID());
    const [result] = await connection.execute(`UPDATE luot_su_dung_thu_do SET trang_thai='SUBMITTING', tinh_phi='POSSIBLE',
      ma_dispatch=?, cho_phep_gui_luc=?, cap_nhat_luc=?, phien_ban=phien_ban+1, xu_ly_tiep_luc=CAST(? AS DATETIME(6))+INTERVAL 15 SECOND
      WHERE ma_luot=? AND ma_kh=${uint64} AND ma_sp=${uint64} AND provider_scope=? AND model_id=? AND category=?
        AND ${beforeDispatch} AND giu_cho_den>? AND tao_luc<=?`,
    [token, clock.nowUtc, clock.nowUtc, clock.nowUtc, binaryId(jobId), owner, catalog.productId, scope, modelId, catalog.category,
      clock.nowUtc, clock.nowUtc]);
    return result.affectedRows === 1 ? token : null;
  });
}

export async function releaseTryOnReservation(jobId, { expiredOnly = false } = {}, pool = db) {
  if (!uuid.test(jobId ?? "")) throw new TryOnError("TRYON_REQUEST_INVALID");
  return withSentinel(pool, async (connection, clock) => {
    const [result] = await connection.execute(`UPDATE luot_su_dung_thu_do SET trang_thai='FAILED', quota='RELEASED', giu_slot=0,
      dong_luc=?, cap_nhat_luc=?, ma_loi='TRYON_NOT_DISPATCHED', lease_token=NULL, lease_den=NULL,
      xu_ly_tiep_luc=NULL, don_dep_anh='VERIFIED', phien_ban=phien_ban+1
      WHERE ma_luot=? AND ${beforeDispatch} AND don_dep_anh='NONE' AND tao_luc<=? ${expiredOnly ? "AND giu_cho_den<=?" : ""}`,
    [clock.nowUtc, clock.nowUtc, binaryId(jobId), clock.nowUtc, ...(expiredOnly ? [clock.nowUtc] : [])]);
    return result.affectedRows === 1;
  });
}

// Fixture-only state transition. A successful CAS never dispatches, including after an uncertain commit.
export async function authorizeMockTryOnDispatch(jobId, pool = db) {
  if (process.env.NODE_ENV !== "test" || process.env.TRYON_PROVIDER_MODE !== "mock") throw new TryOnError("TRYON_UNAVAILABLE");
  if (!uuid.test(jobId ?? "")) throw new TryOnError("TRYON_REQUEST_INVALID");
  return withSentinel(pool, async (connection, clock) => {
    const [result] = await connection.execute(`UPDATE luot_su_dung_thu_do SET trang_thai='SUBMITTING', tinh_phi='POSSIBLE',
      ma_dispatch=?, cho_phep_gui_luc=?, cap_nhat_luc=?, phien_ban=phien_ban+1
      WHERE ma_luot=? AND provider_scope='MOCK' AND ${beforeDispatch} AND giu_cho_den>? AND tao_luc<=?`,
    [binaryId(randomUUID()), clock.nowUtc, clock.nowUtc, binaryId(jobId), clock.nowUtc, clock.nowUtc]);
    return result.affectedRows === 1;
  });
}

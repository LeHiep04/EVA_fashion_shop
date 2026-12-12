import { createHash, randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
import db from "../config/database.js";
import { readTryOnConfig } from "../config/tryon.js";
import { normalizeTryOnImage } from "../middlewares/tryon-upload.middleware.js";
import { TryOnError } from "../utils/tryon-error.js";
import { readTryOnGarment } from "./tryon-assets.js";
import { validProviderId } from "./tryon-fal.js";
import { binaryId, jobIdOf, uuid, authorizeTryOnDispatch, releaseTryOnReservation, reserveTryOn, withSentinel } from "./tryon-quota.service.js";

const objectKey = id => id.toString("hex") + ".jpg";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

async function recordReceipt(pool, id, token, providerId) {
  return withSentinel(pool, async (connection, clock) => {
    await connection.execute(`UPDATE luot_su_dung_thu_do SET trang_thai=?, provider_request_id=?,
      da_nhan_id_luc=IF(? IS NULL,NULL,?), cap_nhat_luc=?, xu_ly_tiep_luc=IF(? IS NULL,NULL,?), phien_ban=phien_ban+1
      WHERE ma_luot=? AND ma_dispatch=? AND trang_thai IN ('SUBMITTING','UNKNOWN') AND provider_request_id IS NULL`,
    [providerId ? "PROCESSING" : "UNKNOWN", providerId, providerId, clock.nowUtc, clock.nowUtc,
      providerId, clock.nowUtc, id, token]);
  });
}

async function claim(pool, scope) {
  return withSentinel(pool, async (connection, clock) => {
    await connection.execute(`UPDATE luot_su_dung_thu_do SET trang_thai='UNKNOWN', cap_nhat_luc=?, xu_ly_tiep_luc=NULL,
      phien_ban=phien_ban+1 WHERE provider_scope=? AND trang_thai='SUBMITTING' AND provider_request_id IS NULL
      AND xu_ly_tiep_luc<=?`, [clock.nowUtc, scope, clock.nowUtc]);
    const [[row]] = await connection.execute(`SELECT ma_luot, provider_request_id, trang_thai,
      cho_phep_gui_luc + INTERVAL 15 MINUTE <= CAST(? AS DATETIME(6)) AS overdue,
      provider_xong_luc + INTERVAL 24 HOUR <= CAST(? AS DATETIME(6)) AS storageExpired
      FROM luot_su_dung_thu_do WHERE provider_scope=? AND provider_request_id IS NOT NULL
        AND trang_thai IN ('PROCESSING','UNKNOWN','STORING','STORAGE_FAILED') AND xu_ly_tiep_luc<=?
        AND (lease_den IS NULL OR lease_den<=?) ORDER BY xu_ly_tiep_luc, ma_luot LIMIT 1 FOR UPDATE`,
    [clock.nowUtc, clock.nowUtc, scope, clock.nowUtc, clock.nowUtc]);
    if (!row) return null;
    const token = randomBytes(16);
    await connection.execute(`UPDATE luot_su_dung_thu_do SET lease_token=?, lease_den=CAST(? AS DATETIME(6))+INTERVAL 90 SECOND,
       trang_thai=IF(trang_thai='STORAGE_FAILED','STORING',trang_thai), dong_luc=NULL, cap_nhat_luc=?, phien_ban=phien_ban+1
       WHERE ma_luot=?`, [token, clock.nowUtc, clock.nowUtc, row.ma_luot]);
    return { ...row, token };
  });
}

async function updateClaim(pool, job, update, values = [], after) {
  return withSentinel(pool, async (connection, clock) => {
    const [result] = await connection.execute(`UPDATE luot_su_dung_thu_do SET ${update}, cap_nhat_luc=?, phien_ban=phien_ban+1
      WHERE ma_luot=? AND lease_token=? AND lease_den>?`, [...values, clock.nowUtc, job.ma_luot, job.token, clock.nowUtc]);
    if (result.affectedRows !== 1) return false;
    if (after) await after(connection, clock);
    return true;
  });
}

const clearLease = "lease_token=NULL, lease_den=NULL";
const storageFailed = async (pool, job, code, retry) => updateClaim(pool, job, `trang_thai='STORAGE_FAILED', ma_loi=?, dong_luc=UTC_TIMESTAMP(6),
  xu_ly_tiep_luc=${retry ? "UTC_TIMESTAMP(6)+INTERVAL 30 SECOND" : "NULL"}, ${clearLease}`, [code]);

async function publish(pool, storage, job, output) {
  const key = objectKey(job.ma_luot);
  let normalized, stored;
  try {
    stored = await storage.read(key);
    if (!stored) {
      if (job.storageExpired || output?.state === "INVALID") {
        return await storageFailed(pool, job, "TRYON_OUTPUT_INVALID", false);
      }
      const file = await output.load();
      try {
        normalized = await normalizeTryOnImage(file).catch(() => null);
      } finally { file.buffer.fill(0); }
      if (!normalized) return await storageFailed(pool, job, "TRYON_OUTPUT_INVALID", false);
      stored = await storage.put(key, normalized);
    }
    const { format, width, height } = await sharp(stored, { limitInputPixels: 12_000_000 }).metadata();
    if (format !== "jpeg" || !width || !height) throw new TryOnError("TRYON_STORAGE_UNAVAILABLE");
    await updateClaim(pool, job, `trang_thai='SUCCEEDED', ma_loi=NULL, dong_luc=UTC_TIMESTAMP(6), xu_ly_tiep_luc=NULL, ${clearLease}`,
      [], (connection, clock) => connection.execute(`INSERT INTO lich_su_thu_do
        (ma_luot,storage_key,mime,kich_thuoc_byte,chieu_rong,chieu_cao,ten_sp_snapshot,tao_luc,het_han_luc,trang_thai_anh)
        SELECT u.ma_luot,?,'image/jpeg',?,?,?,sp.ten_sp,?,CAST(? AS DATETIME(6))+INTERVAL 30 DAY,'READY'
        FROM luot_su_dung_thu_do u LEFT JOIN san_pham sp ON sp.ma_sp=u.ma_sp WHERE u.ma_luot=?`,
      [key, stored.length, width, height, clock.nowUtc, clock.nowUtc, job.ma_luot]));
    return true;
  } catch {
    return storageFailed(pool, job, job.storageExpired ? "TRYON_STORAGE_RETRY_EXPIRED" : "TRYON_STORAGE_UNAVAILABLE", !job.storageExpired);
  } finally {
    normalized?.fill(0);
    stored?.fill(0);
  }
}

async function recoverStorage(pool, provider, storage, job) {
  // An object can have reached disk before a crash or a lost database acknowledgment.
  try {
    const existing = await storage.read(objectKey(job.ma_luot));
    if (existing) { existing.fill(0); return publish(pool, storage, job); }
    if (job.storageExpired) return storageFailed(pool, job, "TRYON_STORAGE_RETRY_EXPIRED", false);
    const output = await provider.result(job.provider_request_id);
    if (output.state === "FAILED") return storageFailed(pool, job, "TRYON_OUTPUT_INVALID", false);
    return publish(pool, storage, job, output);
  } catch { return storageFailed(pool, job, job.storageExpired ? "TRYON_STORAGE_RETRY_EXPIRED" : "TRYON_STORAGE_UNAVAILABLE", !job.storageExpired); }
}

async function checkProvider(pool, provider, storage, job) {
  let output;
  let completed = false;
  try {
    completed = await provider.status(job.provider_request_id) === "COMPLETED";
    if (completed) output = await provider.result(job.provider_request_id);
  } catch { /* A transport failure does not prove the provider's outcome. */ }
  if (!output) {
    if (completed) {
      // The queue confirmed terminal, but a failed result read does not prove success or billing.
      return updateClaim(pool, job, `trang_thai='FAILED', quota='COUNTED', tinh_phi='UNDETERMINED', giu_slot=0,
        provider_xong_luc=UTC_TIMESTAMP(6), dong_luc=UTC_TIMESTAMP(6), bang_chung_ref=provider_request_id,
        doi_soat_boi='PROVIDER', doi_soat_ly_do='TERMINAL_RESULT_PENDING', ma_loi='TRYON_RESULT_PENDING_VERIFICATION',
        xu_ly_tiep_luc=UTC_TIMESTAMP(6)+INTERVAL 5 SECOND, ${clearLease}`);
    }
    return updateClaim(pool, job, `trang_thai=?, xu_ly_tiep_luc=UTC_TIMESTAMP(6)+INTERVAL 5 SECOND, ${clearLease}`,
      [job.overdue || job.trang_thai === "UNKNOWN" ? "UNKNOWN" : "PROCESSING"]);
  }
  if (output.state === "FAILED" || output.state === "NO_CHARGE") {
    const provedFree = output.state === "NO_CHARGE";
    return updateClaim(pool, job, `trang_thai='FAILED', quota=?, tinh_phi=?, giu_slot=0, ma_loi='TRYON_PROVIDER_UNAVAILABLE',
      provider_xong_luc=UTC_TIMESTAMP(6), dong_luc=UTC_TIMESTAMP(6), bang_chung_ref=provider_request_id,
      doi_soat_boi='PROVIDER', doi_soat_ly_do=?, doi_soat_luc=${provedFree ? "UTC_TIMESTAMP(6)" : "NULL"},
      don_dep_anh='VERIFIED', xu_ly_tiep_luc=NULL, ${clearLease}`,
    [provedFree ? "RELEASED" : "COUNTED", provedFree ? "NO_CHARGE" : "UNDETERMINED", provedFree ? "CONFIRMED_NO_CHARGE" : "TERMINAL_FEE_UNKNOWN"]);
  }
  const won = await updateClaim(pool, job, `trang_thai='STORING', quota='COUNTED', tinh_phi='OUTPUT_CONFIRMED', giu_slot=0,
    provider_xong_luc=UTC_TIMESTAMP(6), don_dep_anh='PENDING', xu_ly_tiep_luc=UTC_TIMESTAMP(6),
    thuc_te_usd=IF(provider_scope='MOCK',0,NULL), doi_soat_luc=IF(provider_scope='MOCK',UTC_TIMESTAMP(6),NULL),
    bang_chung_ref=IF(provider_scope='MOCK',provider_request_id,NULL), doi_soat_boi=IF(provider_scope='MOCK','MOCK',NULL),
    doi_soat_ly_do=IF(provider_scope='MOCK','MOCK_NO_CHARGE',NULL)`);
  if (won) await publish(pool, storage, job, output);
  return won;
}

async function recoverTerminalResult(pool, provider, storage, scope) {
  const job = await withSentinel(pool, async connection => {
    const [[row]] = await connection.execute(`SELECT ma_luot,provider_request_id,CAST(phien_ban+1 AS CHAR) version,
      provider_xong_luc<=UTC_TIMESTAMP(6)-INTERVAL 24 HOUR overdue FROM luot_su_dung_thu_do
      WHERE provider_scope=? AND trang_thai='FAILED' AND ma_loi='TRYON_RESULT_PENDING_VERIFICATION'
        AND doi_soat_luc IS NULL AND xu_ly_tiep_luc<=UTC_TIMESTAMP(6) ORDER BY xu_ly_tiep_luc LIMIT 1 FOR UPDATE`, [scope]);
    if (!row) return null;
    await connection.execute(`UPDATE luot_su_dung_thu_do SET phien_ban=phien_ban+1,
      ma_loi=IF(?,'TRYON_RESULT_UNAVAILABLE',ma_loi), cap_nhat_luc=UTC_TIMESTAMP(6),
      xu_ly_tiep_luc=${row.overdue ? "NULL" : "UTC_TIMESTAMP(6)+INTERVAL 90 SECOND"} WHERE ma_luot=?`, [row.overdue,row.ma_luot]);
    return row.overdue ? null : row;
  });
  if (!job) return false;
  let output;
  try { output = await provider.result(job.provider_request_id); } catch { return false; }
  const token = randomBytes(16);
  const failed = ["FAILED","NO_CHARGE"].includes(output.state);
  const provedFree = output.state === "NO_CHARGE";
  const provedBilling = provedFree || (!failed && scope === "MOCK");
  const won = await withSentinel(pool, async connection => {
    const [result] = await connection.execute(`UPDATE luot_su_dung_thu_do SET trang_thai=?, quota=?, tinh_phi=?, ma_loi=?,
      dong_luc=IF(?,UTC_TIMESTAMP(6),NULL), doi_soat_luc=IF(?,UTC_TIMESTAMP(6),NULL), thuc_te_usd=IF(?,0,NULL),
      doi_soat_ly_do=?, don_dep_anh=?, xu_ly_tiep_luc=IF(?,NULL,UTC_TIMESTAMP(6)), lease_token=?,
      lease_den=IF(?,NULL,UTC_TIMESTAMP(6)+INTERVAL 90 SECOND), cap_nhat_luc=UTC_TIMESTAMP(6), phien_ban=phien_ban+1
      WHERE ma_luot=? AND phien_ban=CAST(? AS UNSIGNED) AND trang_thai='FAILED' AND ma_loi='TRYON_RESULT_PENDING_VERIFICATION'`,
    [failed ? "FAILED" : "STORING", provedFree ? "RELEASED" : "COUNTED",
      failed ? (provedFree ? "NO_CHARGE" : "UNDETERMINED") : "OUTPUT_CONFIRMED", failed ? "TRYON_PROVIDER_UNAVAILABLE" : null,
      failed, provedBilling, provedBilling, failed ? (provedFree ? "CONFIRMED_NO_CHARGE" : "TERMINAL_FEE_UNKNOWN") : "OUTPUT_RETRIEVED",
      failed ? "VERIFIED" : "PENDING", failed, failed ? null : token, failed,job.ma_luot,job.version]);
    return Boolean(result.affectedRows);
  });
  if (won && !failed) await publish(pool, storage, {...job,token},output);
  return won;
}

// For a trusted reconciliation operator after correlating a provider receipt out of band. Never mounted on HTTP.
export async function attachVerifiedTryOnReceipt({ jobId, scope, providerId, actor, evidence }, pool = db) {
  if (!uuid.test(jobId) || !["MOCK","FAL_LIVE"].includes(scope) || !validProviderId(providerId) ||
      !/^[\w.-]{1,80}$/.test(actor ?? "") || !/^[\w.-]{1,128}$/.test(evidence ?? "")) throw new TryOnError("TRYON_REQUEST_INVALID");
  return withSentinel(pool, async (connection,clock) => {
    const [result] = await connection.execute(`UPDATE luot_su_dung_thu_do SET trang_thai='PROCESSING',
      provider_request_id=?, da_nhan_id_luc=?, xu_ly_tiep_luc=?, cap_nhat_luc=?, bang_chung_ref=?,
      doi_soat_boi=?, doi_soat_ly_do='VERIFIED_RECEIPT', phien_ban=phien_ban+1
      WHERE ma_luot=? AND provider_scope=? AND trang_thai='UNKNOWN' AND provider_request_id IS NULL AND ma_dispatch IS NOT NULL`,
    [providerId,clock.nowUtc,clock.nowUtc,clock.nowUtc,evidence,actor,binaryId(jobId),scope]);
    return Boolean(result.affectedRows);
  });
}

// Billing evidence is supplied by an authenticated operational integration, never by the customer API.
export async function recordVerifiedTryOnCharge({ jobId, providerId, actor, evidence, amount }, pool = db) {
  if (!uuid.test(jobId) || !validProviderId(providerId) || !/^[\w.-]{1,80}$/.test(actor ?? "") ||
      !/^[\w.-]{1,128}$/.test(evidence ?? "") || typeof amount !== "string" ||
      !/^(?:0|[1-9]\d{0,3})(?:\.\d{1,6})?$/.test(amount)) throw new TryOnError("TRYON_REQUEST_INVALID");
  const free = /^0(?:\.0+)?$/.test(amount);
  return withSentinel(pool, async (connection,clock) => {
    const [result] = await connection.execute(`UPDATE luot_su_dung_thu_do SET thuc_te_usd=?, doi_soat_luc=?,
      doi_soat_boi=?, bang_chung_ref=?, doi_soat_ly_do='VERIFIED_BILLING',
      quota=IF(tinh_phi='UNDETERMINED' AND ?,'RELEASED',quota),
      tinh_phi=IF(tinh_phi='UNDETERMINED',IF(?,'NO_CHARGE','BILLED'),tinh_phi), cap_nhat_luc=?, phien_ban=phien_ban+1
      WHERE ma_luot=? AND provider_request_id=? AND doi_soat_luc IS NULL AND trang_thai IN ('SUCCEEDED','STORAGE_FAILED','FAILED')
        AND (tinh_phi='OUTPUT_CONFIRMED' OR (tinh_phi='UNDETERMINED' AND xu_ly_tiep_luc IS NULL))`,
    [amount,clock.nowUtc,actor,evidence,free,free,clock.nowUtc,binaryId(jobId),providerId]);
    return Boolean(result.affectedRows);
  });
}

export function createTryOnLifecycle({ provider, storage, scope, roots, pool = db }) {
  return Object.freeze({
    storage,
    scope,
    async submit({ accountId, key, body, person }) {
      const config = readTryOnConfig();
      if (config.state !== "validation-only" || (process.env.TRYON_PROVIDER_MODE === "mock" ? "MOCK" : "FAL_LIVE") !== scope) {
        throw new TryOnError("TRYON_UNAVAILABLE");
      }
      const reservation = await reserveTryOn({ accountId, body, key, normalizedImage: person }, pool);
      if (reservation.replay) return reservation;
      const { job, catalog } = reservation;
      let garment, verification, token;
      try {
        garment = await readTryOnGarment(catalog.asset, roots);
        verification = await readTryOnGarment(catalog.asset, roots);
        if (digest(garment) !== digest(verification)) throw new TryOnError("TRYON_PRODUCT_UNSUPPORTED");
        if (readTryOnConfig().state !== "validation-only") throw new TryOnError("TRYON_DISABLED");
        // Authorization rechecks the pinned image locator, category, product and owner under the sentinel.
        token = await authorizeTryOnDispatch({ jobId: job.id, accountId, catalog, scope, modelId: config.modelId }, pool);
      } catch (error) {
        console.warn("[TRYON] Preparation failed:", {
          name: error?.name,
          code: error?.code,
        });

        // A conditional release succeeds only if no durable dispatch authorization exists.
        await releaseTryOnReservation(job.id, {}, pool).catch(() => {});
      } finally { verification?.fill(0); }
      try {
        if (token) {
          let providerId = null;
          try {
            const receipt = await provider.submit({
              modelId: config.modelId,
              category: catalog.category,
              garmentPhotoType: catalog.garmentPhotoType ?? "auto",
              person,
              garment,
            });
            if (validProviderId(receipt)) providerId = receipt;
          } catch { /* Keep the slot and quota when submission cannot be proven absent. */ }
          // Retrying the receipt write can repair a transient database failure without resubmitting inference.
          for (const pause of providerId ? [0,150,500] : [0]) {
            if (pause) await delay(pause);
            try { await recordReceipt(pool,binaryId(job.id),token,providerId); break; }
            catch { /* A surviving missing receipt remains UNKNOWN for evidence-based reconciliation. */ }
          }
        }
      } finally { garment?.fill(0); }
      return { replay: false, job };
    },
    async reconcile() {
      const [expired] = await pool.execute(`SELECT ma_luot FROM luot_su_dung_thu_do WHERE provider_scope=?
        AND trang_thai='RESERVED' AND giu_cho_den<=UTC_TIMESTAMP(6) ORDER BY giu_cho_den LIMIT 20`, [scope]);
      for (const row of expired) await releaseTryOnReservation(jobIdOf(row.ma_luot), { expiredOnly: true }, pool);
      const job = await claim(pool, scope);
      if (!job) return recoverTerminalResult(pool, provider, storage, scope);
      if (["STORING", "STORAGE_FAILED"].includes(job.trang_thai)) return recoverStorage(pool, provider, storage, job);
      return checkProvider(pool, provider, storage, job);
    },
  });
}

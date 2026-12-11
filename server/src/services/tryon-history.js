import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import db from "../config/database.js";
import { TryOnError } from "../utils/tryon-error.js";
import { resolveTryOnCustomer } from "./tryon.service.js";
import { binaryId, jobIdOf, publicJob, projection, uint64, utcIso, uuid, withSentinel } from "./tryon-quota.service.js";

const historyVisible = `h.tao_luc>UTC_TIMESTAMP(6)-INTERVAL 90 DAY AND (h.ly_do_xoa IS NULL OR h.ly_do_xoa='EXPIRY')`;
const historyJoin = `FROM lich_su_thu_do h JOIN luot_su_dung_thu_do u ON u.ma_luot=h.ma_luot
  LEFT JOIN san_pham sp ON sp.ma_sp=u.ma_sp`;
const historyFields = `h.ma_luot, h.storage_key, h.mime, h.trang_thai_anh, h.ly_do_xoa,
  DATE_FORMAT(h.tao_luc,'%Y-%m-%d %H:%i:%s.%f') created, DATE_FORMAT(h.het_han_luc,'%Y-%m-%d %H:%i:%s.%f') expires,
  h.het_han_luc<=UTC_TIMESTAMP(6) expired, CAST(u.ma_sp AS CHAR) productId, h.ten_sp_snapshot productName,
  sp.ma_sp IS NOT NULL AND sp.trang_thai<>'HIDDEN' available`;

function historyDto(row) {
  const id = jobIdOf(row.ma_luot);
  const imageState = row.expired || row.ly_do_xoa === "EXPIRY" ? "EXPIRED" : row.trang_thai_anh;
  return { id, createdAt: utcIso(row.created), expiresAt: utcIso(row.expires), imageState,
    product: { id: row.productId, name: row.productName, available: Boolean(row.available) },
    imagePath: imageState === "READY" ? `/api/try-on/history/${id}/image` : null };
}

function requireJobId(id) {
  if (!uuid.test(id)) throw new TryOnError("TRYON_REQUEST_INVALID");
  return binaryId(id);
}

export async function readTryOnJob(account, identifier, byKey = false, pool = db) {
  const owner = await resolveTryOnCustomer(account, pool);
  if (byKey && (typeof identifier !== "string" || identifier[14] !== "7")) throw new TryOnError("TRYON_REQUEST_INVALID");
  const id = requireJobId(identifier);
  if (byKey) {
    const [[{ now }]] = await pool.query("SELECT FLOOR(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3))*1000) now");
    const age = Number(now) - id.readUIntBE(0, 6);
    if (age < -300_000) throw new TryOnError("TRYON_REQUEST_INVALID");
    if (age > 86_400_000) throw new TryOnError("TRYON_KEY_EXPIRED");
  }
  const [[row]] = await pool.execute(`SELECT ${projection}, EXISTS(SELECT 1 FROM lich_su_thu_do h
    WHERE h.ma_luot=luot_su_dung_thu_do.ma_luot AND ${historyVisible}) historyVisible FROM luot_su_dung_thu_do
    WHERE loai='REQUEST' AND ma_kh=${uint64} AND ${byKey ? "khoa_yeu_cau" : "ma_luot"}=?`, [owner, id]);
  if (!row) throw new TryOnError("TRYON_JOB_NOT_FOUND");
  return publicJob(row);
}

function cursorTag(owner, value) {
  const secret = process.env.TRYON_FINGERPRINT_SECRET;
  if (!/^[a-f0-9]{64}$/i.test(secret ?? "")) throw new TryOnError("TRYON_UNAVAILABLE");
  return createHmac("sha256", Buffer.from(secret, "hex")).update(`eva-tryon-history-v1:${owner}:${value}`).digest();
}

function readCursor(owner, cursor) {
  if (typeof cursor !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(cursor)) throw new TryOnError("TRYON_REQUEST_INVALID");
  const buf = Buffer.from(cursor, "base64url");
  const value = buf.subarray(32).toString("ascii");
  if (buf.length !== 90 || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{6}[a-f0-9]{32}$/.test(value) ||
      !timingSafeEqual(buf.subarray(0, 32), cursorTag(owner, value))) throw new TryOnError("TRYON_REQUEST_INVALID");
  return [value.slice(0, 26), Buffer.from(value.slice(26), "hex")];
}

export async function listTryOnHistory(account, query, pool = db) {
  if (Object.keys(query).some(key => !["limit", "cursor"].includes(key)) ||
      (query.limit !== undefined && (typeof query.limit !== "string" || !/^(?:[1-9]|[1-4][0-9]|50)$/.test(query.limit)))) {
    throw new TryOnError("TRYON_REQUEST_INVALID");
  }
  const owner = await resolveTryOnCustomer(account, pool);
  const limit = Number(query.limit ?? 20);
  const cursor = query.cursor === undefined ? null : readCursor(owner, query.cursor);
  const [rows] = await pool.execute(`SELECT ${historyFields} ${historyJoin} WHERE u.ma_kh=${uint64} AND ${historyVisible}
    ${cursor ? "AND (h.tao_luc<? OR (h.tao_luc=? AND h.ma_luot<?))" : ""}
    ORDER BY h.tao_luc DESC,h.ma_luot DESC LIMIT ${limit + 1}`, [owner, ...(cursor ? [cursor[0], ...cursor] : [])]);
  const page = rows.slice(0, limit);
  let nextCursor = null;
  if (rows.length > limit) {
    const row = page.at(-1);
    const value = row.created + row.ma_luot.toString("hex");
    nextCursor = Buffer.concat([cursorTag(owner, value), Buffer.from(value)]).toString("base64url");
  }
  return { items: page.map(historyDto), nextCursor };
}

async function ownedHistory(account, id, pool) {
  const key = requireJobId(id);
  const owner = await resolveTryOnCustomer(account, pool);
  const [[row]] = await pool.execute(`SELECT ${historyFields} ${historyJoin} WHERE u.ma_kh=${uint64} AND h.ma_luot=?
    AND ${historyVisible}`, [owner, key]);
  if (!row) throw new TryOnError("TRYON_JOB_NOT_FOUND");
  return row;
}

export async function readTryOnHistory(account, id, pool = db) {
  return historyDto(await ownedHistory(account, id, pool));
}

export async function readTryOnHistoryImage(account, id, storage, pool = db) {
  const row = await ownedHistory(account, id, pool);
  if (row.expired || row.ly_do_xoa === "EXPIRY") throw new TryOnError("TRYON_IMAGE_EXPIRED");
  if (row.trang_thai_anh !== "READY") throw new TryOnError("TRYON_IMAGE_MISSING");
  if (!storage) throw new TryOnError("TRYON_STORAGE_UNAVAILABLE");
  const data = await storage.read(row.storage_key);
  if (!data) throw new TryOnError("TRYON_IMAGE_MISSING");
  return { data, mime: row.mime };
}

export async function deleteTryOnHistory(account, id, pool = db) {
  const key = requireJobId(id);
  return withSentinel(pool, async (connection, clock) => {
    const owner = await resolveTryOnCustomer(account, connection, true);
    const [[row]] = await connection.execute(`SELECT h.trang_thai_anh state, h.ly_do_xoa reason FROM luot_su_dung_thu_do u
      JOIN lich_su_thu_do h ON h.ma_luot=u.ma_luot WHERE u.ma_kh=${uint64} AND u.ma_luot=?
      AND h.tao_luc>UTC_TIMESTAMP(6)-INTERVAL 90 DAY FOR UPDATE`, [owner, key]);
    if (!row || row.reason === "ACCOUNT") throw new TryOnError("TRYON_JOB_NOT_FOUND");
    if (row.state === "DELETED") return false;
    if (row.state === "EXPIRED") {
      await connection.execute("UPDATE lich_su_thu_do SET trang_thai_anh='DELETED',ly_do_xoa='USER',phien_ban=phien_ban+1 WHERE ma_luot=?", [key]);
      return false;
    }
    if (row.state !== "DELETE_PENDING" || row.reason === "EXPIRY") {
      await connection.execute(`UPDATE lich_su_thu_do SET trang_thai_anh='DELETE_PENDING',ly_do_xoa='USER',
        yeu_cau_xoa_luc=COALESCE(yeu_cau_xoa_luc,?),xu_ly_tiep_luc=?,phien_ban=phien_ban+1 WHERE ma_luot=?`, [clock.nowUtc, clock.nowUtc, key]);
    }
    return true;
  });
}

export async function cleanTryOnHistory(storage, pool = db, scope = null) {
  const token = randomBytes(16);
  const row = await withSentinel(pool, async connection => {
    const [[candidate]] = await connection.execute(`SELECT h.ma_luot, h.storage_key, h.ly_do_xoa FROM lich_su_thu_do h
      JOIN luot_su_dung_thu_do u ON u.ma_luot=h.ma_luot WHERE (? IS NULL OR u.provider_scope=?) AND
      ((h.trang_thai_anh IN ('READY','MISSING') AND h.het_han_luc<=UTC_TIMESTAMP(6)) OR
      (h.trang_thai_anh='DELETE_PENDING' AND h.xu_ly_tiep_luc<=UTC_TIMESTAMP(6) AND (h.lease_den IS NULL OR h.lease_den<=UTC_TIMESTAMP(6))))
      ORDER BY COALESCE(h.xu_ly_tiep_luc,h.het_han_luc), h.ma_luot LIMIT 1 FOR UPDATE`, [scope,scope]);
    if (!candidate) return null;
    await connection.execute(`UPDATE lich_su_thu_do SET trang_thai_anh='DELETE_PENDING', ly_do_xoa=COALESCE(ly_do_xoa,'EXPIRY'),
      yeu_cau_xoa_luc=COALESCE(yeu_cau_xoa_luc,UTC_TIMESTAMP(6)), xu_ly_tiep_luc=UTC_TIMESTAMP(6), lease_token=?,
      lease_den=UTC_TIMESTAMP(6)+INTERVAL 90 SECOND, phien_ban=phien_ban+1 WHERE ma_luot=?`, [token,candidate.ma_luot]);
    return candidate;
  });
  if (!row) return false;
  let removed = false;
  try { await storage.remove(row.storage_key); removed = true; } catch { /* Reclaim after the retry delay. */ }
  return withSentinel(pool, async connection => {
    const [result] = await connection.execute(`UPDATE lich_su_thu_do SET lease_token=NULL,lease_den=NULL,phien_ban=phien_ban+1,
      ${removed ? "trang_thai_anh=IF(ly_do_xoa='EXPIRY','EXPIRED','DELETED'), xoa_xong_luc=UTC_TIMESTAMP(6), xu_ly_tiep_luc=NULL"
        : "xu_ly_tiep_luc=UTC_TIMESTAMP(6)+INTERVAL 30 SECOND"}
      WHERE ma_luot=? AND lease_token=? AND lease_den>UTC_TIMESTAMP(6)`, [row.ma_luot,token]);
    if (removed && result.affectedRows) await connection.execute("UPDATE luot_su_dung_thu_do SET don_dep_anh='VERIFIED' WHERE ma_luot=?", [row.ma_luot]);
    return Boolean(result.affectedRows);
  });
}

export async function purgeTryOnMetadata(storage, pool = db, scope = null) {
  const [failed] = await pool.execute(`SELECT ma_luot FROM luot_su_dung_thu_do WHERE trang_thai='STORAGE_FAILED'
    AND (? IS NULL OR provider_scope=?)
    AND don_dep_anh='PENDING' AND xu_ly_tiep_luc IS NULL AND dong_luc<=UTC_TIMESTAMP(6)-INTERVAL 24 HOUR
    ORDER BY dong_luc LIMIT 20`, [scope,scope]);
  for (const {ma_luot} of failed) {
    await storage.remove(ma_luot.toString("hex")+".jpg");
    await withSentinel(pool, connection => connection.execute(`UPDATE luot_su_dung_thu_do SET don_dep_anh='VERIFIED'
      WHERE ma_luot=? AND trang_thai='STORAGE_FAILED' AND don_dep_anh='PENDING' AND xu_ly_tiep_luc IS NULL`, [ma_luot]));
  }
  await withSentinel(pool, async connection => {
    await connection.execute(`DELETE FROM lich_su_thu_do WHERE tao_luc<=UTC_TIMESTAMP(6)-INTERVAL 90 DAY
      AND trang_thai_anh IN ('EXPIRED','DELETED') AND EXISTS(SELECT 1 FROM luot_su_dung_thu_do u
        WHERE u.ma_luot=lich_su_thu_do.ma_luot AND (? IS NULL OR u.provider_scope=?)) ORDER BY tao_luc LIMIT 50`, [scope,scope]);
    await connection.execute(`DELETE FROM luot_su_dung_thu_do WHERE loai='REQUEST' AND trang_thai IN ('FAILED','SUCCEEDED','STORAGE_FAILED')
      AND (? IS NULL OR provider_scope=?)
      AND don_dep_anh='VERIFIED' AND (tinh_phi='NOT_SENT' OR doi_soat_luc IS NOT NULL) AND ngay_quota<DATE(UTC_TIMESTAMP(6)+INTERVAL 7 HOUR)
      AND GREATEST(dong_luc,COALESCE(doi_soat_luc,dong_luc))<=UTC_TIMESTAMP(6)-INTERVAL 90 DAY
      AND NOT EXISTS(SELECT 1 FROM lich_su_thu_do h WHERE h.ma_luot=luot_su_dung_thu_do.ma_luot)
      ORDER BY dong_luc LIMIT 50`, [scope,scope]);
  });
  await storage.sweep(async key => {
    const [[row]] = await pool.execute(`SELECT EXISTS(SELECT 1 FROM lich_su_thu_do WHERE storage_key=? AND
      trang_thai_anh IN ('READY','MISSING','DELETE_PENDING')) OR EXISTS(SELECT 1 FROM luot_su_dung_thu_do
      WHERE ma_luot=? AND (trang_thai='STORING' OR (trang_thai='STORAGE_FAILED' AND xu_ly_tiep_luc IS NOT NULL))) referenced`,
    [key, Buffer.from(key.slice(0,32),"hex")]);
    return Boolean(row.referenced);
  }, Date.now() - 24 * 3600_000);
}

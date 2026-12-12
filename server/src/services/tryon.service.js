import db from "../config/database.js";
import { readOrderId } from "../utils/order-id.js";
import { TryOnError } from "../utils/tryon-error.js";

const categories = new Map([
  ["áo", "tops"], ["áo thun", "tops"], ["áo khoác", "tops"], ["blazer", "tops"],
  ["quần", "bottoms"], ["chân váy", "bottoms"], ["váy liền", "one-pieces"], ["đầm", "one-pieces"],
]);
const fields = new Set([
  "productId",
  "variantId",
  "productImageId",
  "consentVersion",
  "consentAccepted",
  "category",
  "garmentPhotoType",
]);

const allowedCategories = new Set([
  "auto",
  "tops",
  "bottoms",
  "one-pieces",
]);

const allowedPhotoTypes = new Set([
  "auto",
  "flat-lay",
  "model",
]);

const uuidV7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function parseTryOnRequest(body, key, consentVersion, now = Date.now()) {
  if (Object.keys(body).some(field => !fields.has(field) || typeof body[field] !== "string") ||
      !readOrderId(body.productId) || ["variantId", "productImageId"].some(field =>
        body[field] !== undefined && !readOrderId(body[field])) ||
      typeof key !== "string" || !uuidV7.test(key) || body.consentAccepted !== "true") {
    throw new TryOnError("TRYON_REQUEST_INVALID");
  }
  const keyTime = Number.parseInt(key.slice(0, 13).replace("-", ""), 16);
  if (keyTime < now - 86_400_000 || keyTime > now + 300_000) {
    throw new TryOnError("TRYON_REQUEST_INVALID");
  }
  if (body.consentVersion !== consentVersion) throw new TryOnError("TRYON_CONSENT_OUTDATED");
  if (
    body.category !== undefined &&
    !allowedCategories.has(body.category)
  ) {
    throw new TryOnError("TRYON_REQUEST_INVALID");
  }

  if (
    body.garmentPhotoType !== undefined &&
    !allowedPhotoTypes.has(body.garmentPhotoType)
  ) {
    throw new TryOnError("TRYON_REQUEST_INVALID");
  }

  return {
    productId: body.productId,
    variantId: body.variantId,
    productImageId: body.productImageId,
    requestedCategory: body.category,
    garmentPhotoType: body.garmentPhotoType,
  };
}

export async function resolveTryOnCustomer(account, connection = db, lock = false) {
  const id = readOrderId(account);
  if (!id) throw new TryOnError("AUTH_FORBIDDEN");
  // The intermediate decimal preserves IDs above signed BIGINT in prepared statements.
  const [[customer]] = await connection.execute(`SELECT CAST(kh.ma_kh AS CHAR) AS id
    FROM khach_hang kh JOIN tai_khoan tk ON tk.ma_tk = kh.ma_tk
    WHERE tk.ma_tk = CAST(CAST(? AS DECIMAL(20,0)) AS UNSIGNED) AND tk.vai_tro = 'CUSTOMER' AND tk.trang_thai = 'ACTIVE'
    ${lock ? "FOR SHARE" : ""}`, [id]);
  if (!customer) throw new TryOnError("AUTH_FORBIDDEN");
  return customer.id;
}

export function garmentCategory(category, title) {
  const name = category.normalize("NFC").trim().toLocaleLowerCase("vi");
  if (name !== "váy") return categories.get(name);
  const label = title.normalize("NFC").trim().toLocaleLowerCase("vi");
  if (/^chân váy(?:\s|$)/u.test(label)) return "bottoms";
  if (/^(váy liền|đầm)(?:\s|$)/u.test(label)) return "one-pieces";
  return undefined;
}

export async function resolveTryOnProduct(
  {
    productId,
    variantId,
    productImageId,
    requestedCategory,
  },
  connection = db,
  lock = false
) {
  const [[product]] = await connection.execute(`SELECT sp.ten_sp AS title, dm.ten_dm AS category,
      CAST(ha.ma_anh AS CHAR) AS imageId, ha.url_anh AS asset,
      IF(? IS NULL, 1, bt.ma_bien_the IS NOT NULL) AS variantValid
    FROM san_pham sp JOIN danh_muc dm ON dm.ma_dm = sp.ma_dm
    LEFT JOIN bien_the_san_pham bt ON bt.ma_sp = sp.ma_sp AND bt.ma_bien_the = CAST(CAST(? AS DECIMAL(20,0)) AS UNSIGNED) AND bt.trang_thai = 1
    LEFT JOIN hinh_anh_san_pham ha ON ha.ma_sp = sp.ma_sp AND (? IS NULL OR ha.ma_anh = CAST(CAST(? AS DECIMAL(20,0)) AS UNSIGNED))
    WHERE sp.ma_sp = CAST(CAST(? AS DECIMAL(20,0)) AS UNSIGNED) AND sp.trang_thai <> 'HIDDEN' AND dm.trang_thai = 1
    ORDER BY ha.la_anh_chinh DESC, ha.thu_tu, ha.ma_anh LIMIT 1 ${lock ? "FOR SHARE" : ""}`,
  [variantId ?? null, variantId ?? null, productImageId ?? null, productImageId ?? null, productId]);
  if (!product) throw new TryOnError("TRYON_PRODUCT_NOT_FOUND");
  const category = garmentCategory(product.category, product.title);
  if (!category || !product.variantValid || !product.imageId || !product.asset?.trim()) {
    throw new TryOnError("TRYON_PRODUCT_UNSUPPORTED");
  }
  const effectiveCategory =
    requestedCategory && requestedCategory !== "auto"
      ? requestedCategory
      : category;

  return {
    category: effectiveCategory,
    catalogCategory: category,
    imageId: product.imageId,
    asset: product.asset,
  };
}

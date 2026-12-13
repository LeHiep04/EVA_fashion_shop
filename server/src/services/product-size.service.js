import db from "../config/database.js";
import { readOrderId } from "../utils/order-id.js";

// Shared read model for public product details and the AI assistant.
export async function getPublicSizeGuidesForProducts(productIds) {
  const ids = [...new Set(productIds.map(readOrderId))];
  if (!ids.length) return [];
  if (ids.length > 50 || ids.includes(null)) throw new Error("Invalid size query IDs");
  const placeholders = ids.map(() => "CAST(? AS UNSIGNED)").join(",");
  const [rows] = await db.execute(`
    SELECT CAST(b.ma_sp AS CHAR) AS ma_sp, b.ma_size, k.ten_size, b.chieu_cao_min, b.chieu_cao_max,
           b.can_nang_min, b.can_nang_max, b.vong_nguc, b.vong_eo, b.ghi_chu,
           (p.trang_thai <> 'OUT_OF_STOCK' AND EXISTS (SELECT 1 FROM bien_the_san_pham v
             WHERE v.ma_sp=b.ma_sp AND v.ma_size=b.ma_size
               AND v.trang_thai=1 AND v.so_luong_ton>0)) AS available
    FROM bang_size_san_pham b
    JOIN kich_thuoc k ON k.ma_size=b.ma_size
    JOIN san_pham p ON p.ma_sp=b.ma_sp
    WHERE b.ma_sp IN (${placeholders}) AND p.trang_thai <> 'HIDDEN'
      AND EXISTS (SELECT 1 FROM bien_the_san_pham v
        WHERE v.ma_sp=b.ma_sp AND v.ma_size=b.ma_size AND v.trang_thai=1)
    ORDER BY b.ma_sp, CASE UPPER(k.ten_size) WHEN 'XS' THEN 1 WHEN 'S' THEN 2
      WHEN 'M' THEN 3 WHEN 'L' THEN 4 WHEN 'XL' THEN 5 WHEN 'XXL' THEN 6 ELSE 7 END,
      b.ma_size`, ids);
  return rows;
}

export async function getPublicSizeGuides(productId) {
  const rows = await getPublicSizeGuidesForProducts([productId]);
  return rows.map(({ ma_sp: _productId, ...row }) => row);
}

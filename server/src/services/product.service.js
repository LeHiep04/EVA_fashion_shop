
import db from "../config/database.js";
import { getActiveSaleCampaigns, applyActiveSaleToProducts } from "./product-sale.service.js";

const CHAT_PRODUCT_LIMIT = 3;
const categoryNames = {
  ao: ["Áo", "Áo thun", "Áo sơ mi", "Áo khoác"],
  ao_thun: ["Áo thun"],
  quan: ["Quần"],
  vay: ["Váy", "Đầm", "Váy đầm"],
  phu_kien: ["Phụ kiện"],
  giay: ["Giày", "giay"],
};

const recommendationFields = `
  sp.ma_sp,
  sp.ma_dm,
  sp.ten_sp,
  sp.gia,
  sp.gia_khuyen_mai,
  (
    SELECT ha.url_anh
    FROM hinh_anh_san_pham ha
    WHERE ha.ma_sp = sp.ma_sp AND NULLIF(TRIM(ha.url_anh), '') IS NOT NULL
    ORDER BY (ha.la_anh_chinh = 1) DESC, ha.thu_tu ASC, ha.ma_anh ASC
    LIMIT 1
  ) AS hinh_anh
`;

function buildRecommendation(product) {
  return { ...product, url: `/products/${product.ma_sp}` };
}

// Lấy danh sách sản phẩm từ MySQL
export async function getFeaturedProducts() {
  const [products] = await db.query(`
    SELECT
      sp.ma_sp,
      sp.ma_dm,
      sp.ten_sp,
      sp.mo_ta,
      sp.gia,
      sp.gia_khuyen_mai,
      sp.trang_thai,
      sp.luot_ban,
      dm.ten_dm
    FROM san_pham sp
    LEFT JOIN danh_muc dm ON dm.ma_dm = sp.ma_dm
    WHERE sp.trang_thai <> 'HIDDEN'
    ORDER BY sp.luot_ban DESC, sp.ngay_tao DESC, sp.ma_sp DESC
  `);

  console.log("[PRODUCT] Số sản phẩm:", products.length);

  return applyActiveSaleToProducts(products, await getActiveSaleCampaigns());
}

// Chuyển dữ liệu sản phẩm thành ngữ cảnh cho AI
export function buildProductContext(products) {
  if (!products.length) {
    return "Chua co san pham trong database.";
  }

  return products
    .map((product) => `
Ma san pham: ${product.ma_sp}
Ten: ${product.ten_sp}
Danh muc: ${product.ten_dm ?? "Chua co danh muc"}
Mo ta: ${product.mo_ta || "Chua co mo ta"}
Gia goc: ${product.gia} VND
Gia khuyen mai: ${product.gia_khuyen_mai ?? "Khong co"}
Trang thai: ${product.trang_thai}
Luot ban: ${product.luot_ban}
    `)
    .join("\n");
}

// Lấy bảng size của các sản phẩm từ MySQL
export async function getProductSizeContext(products) {
  if (!products.length) {
    return "Chua co thong tin bang size.";
  }

  const productIds = products.map((product) => product.ma_sp);
  const placeholders = productIds.map(() => "?").join(",");

  const [sizes] = await db.query(
    `
      SELECT
        sp.ma_sp,
        sp.ten_sp,
        kt.ten_size,
        bss.chieu_cao_min,
        bss.chieu_cao_max,
        bss.can_nang_min,
        bss.can_nang_max,
        bss.vong_nguc,
        bss.vong_eo,
        bss.ghi_chu
      FROM bang_size_san_pham bss
      JOIN san_pham sp
        ON sp.ma_sp = bss.ma_sp
      JOIN kich_thuoc kt
        ON kt.ma_size = bss.ma_size
      WHERE bss.ma_sp IN (${placeholders})
      ORDER BY sp.ma_sp, kt.ma_size
    `,
    productIds
  );

  if (!sizes.length) {
    return "Chua co bang size cho cac san pham hien tai.";
  }

  return sizes
    .map((size) => `
  Ma san pham: ${size.ma_sp}
  San pham: ${size.ten_sp}
  Size: ${size.ten_size}
  Chieu cao: ${
        size.chieu_cao_min != null && size.chieu_cao_max != null
          ? `${size.chieu_cao_min} - ${size.chieu_cao_max} cm`
          : "Chua co thong tin"
      }
  Can nang: ${
        size.can_nang_min != null && size.can_nang_max != null
          ? `${size.can_nang_min} - ${size.can_nang_max} kg`
          : "Chua co thong tin"
      }
  Vong nguc: ${size.vong_nguc ?? "Chua co thong tin"} cm
  Vong eo: ${size.vong_eo ?? "Chua co thong tin"} cm
  Ghi chu: ${size.ghi_chu || "Khong co"}
      `)
      .join("\n");
  }

export async function getChatCatalogProducts({ category, price } = {}) {
  const categories = categoryNames[category];
  const conditions = ["sp.trang_thai <> 'HIDDEN'"];
  const params = [];

  if (categories) {
    const placeholders = categories.map(() => "?").join(", ");
    conditions.push(`dm.ten_dm IN (${placeholders})`);
    params.push(...categories);
  }

  const [products] = await db.query(
    `
    SELECT ${recommendationFields}
    FROM san_pham sp
    LEFT JOIN danh_muc dm ON dm.ma_dm = sp.ma_dm
    WHERE ${conditions.join(" AND ")}
    ${price ? "" : "ORDER BY sp.luot_ban DESC, sp.ngay_tao DESC, sp.ma_sp DESC LIMIT ?"}
    `,
    price ? params : [...params, CHAT_PRODUCT_LIMIT]
  );

  const pricedProducts = applyActiveSaleToProducts(products, await getActiveSaleCampaigns());
  if (!price) return pricedProducts.map(buildRecommendation);

  const sellingPrice = (product) => Number(product.gia_khuyen_mai ?? product.gia);
  return pricedProducts
    .filter((product) => {
      const amount = sellingPrice(product);
      return (price.min == null || (price.includeMin ? amount >= price.min : amount > price.min))
        && (price.max == null || (price.includeMax ? amount <= price.max : amount < price.max));
    })
    .sort((a, b) => sellingPrice(a) - sellingPrice(b) || a.ma_sp - b.ma_sp)
    .slice(0, CHAT_PRODUCT_LIMIT)
    .map(buildRecommendation);
}

export async function getChatProductsByIds(ids) {
  const uniqueIds = [...new Set(ids)].slice(0, CHAT_PRODUCT_LIMIT);
  if (!uniqueIds.length) return [];

  const placeholders = uniqueIds.map(() => "?").join(", ");
  const [products] = await db.query(
    `
    SELECT ${recommendationFields}
    FROM san_pham sp
    WHERE sp.trang_thai <> 'HIDDEN' AND sp.ma_sp IN (${placeholders})
    `,
    uniqueIds
  );

  const pricedProducts = applyActiveSaleToProducts(products, await getActiveSaleCampaigns());
  const byId = new Map(pricedProducts.map((product) => [String(product.ma_sp), product]));
  return uniqueIds
    .map((id) => byId.get(String(id)))
    .filter(Boolean)
    .map(buildRecommendation);
}

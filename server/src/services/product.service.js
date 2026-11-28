
import db from "../config/database.js";

// Lấy danh sách sản phẩm từ MySQL
export async function getFeaturedProducts() {
  const [products] = await db.query(`
    SELECT
      ma_sp,
      ten_sp,
      mo_ta,
      gia,
      gia_khuyen_mai,
      trang_thai,
      luot_ban
    FROM san_pham
    WHERE trang_thai <> 'HIDDEN'
    ORDER BY luot_ban DESC, ngay_tao DESC
  `);

  console.log("[PRODUCT] Số sản phẩm:", products.length);

  return products;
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

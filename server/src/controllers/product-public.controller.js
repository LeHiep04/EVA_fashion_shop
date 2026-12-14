/**
 * [File]: product-public.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module product-public.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: getProducts, activeCampaigns, pricedProducts, getProductById, product, getProductOptions
 */
import db from "../config/database.js";
import { ensureSizeGuideTable } from "../utils/product-helpers.js";
import {
  getActiveSaleCampaigns,
  applyActiveSaleToProduct,
  applyActiveSaleToProducts,
} from "../services/product-sale.service.js";

// Lấy danh sách sản phẩm
export async function getProducts(req, res) {
  try {
    const [products] = await db.query(`
      SELECT
        sp.*,
        (
          SELECT ha.url_anh
          FROM hinh_anh_san_pham ha
          WHERE ha.ma_sp = sp.ma_sp
          ORDER BY
            ha.la_anh_chinh DESC,
            ha.thu_tu ASC,
            ha.ma_anh ASC
          LIMIT 1
        ) AS hinh_anh
      FROM san_pham sp
      WHERE sp.trang_thai <> 'HIDDEN'
      ORDER BY sp.ngay_tao DESC
    `);

    const activeCampaigns = await getActiveSaleCampaigns();
    const pricedProducts = applyActiveSaleToProducts(products, activeCampaigns);

    res.json({
      success: true,
      total: pricedProducts.length,
      data: pricedProducts,
    });
  } catch (error) {
    console.error("Get products error:", error);

    res.status(500).json({
      success: false,
      message: "Không thể lấy danh sách sản phẩm.",
      detail: error.message,
    });
  }
}

// Lấy chi tiết sản phẩm kèm biến thể

export async function getProductById(req, res) {
  try {
    const { id } = req.params;

    const [products] = await db.query(
      `
        SELECT
          sp.*,
          dm.ten_dm,
          (
            SELECT ha.url_anh
            FROM hinh_anh_san_pham ha
            WHERE ha.ma_sp = sp.ma_sp
            ORDER BY
              ha.la_anh_chinh DESC,
              ha.thu_tu ASC,
              ha.ma_anh ASC
            LIMIT 1
          ) AS hinh_anh
        FROM san_pham sp
        LEFT JOIN danh_muc dm ON dm.ma_dm = sp.ma_dm
        WHERE sp.ma_sp = ?
          AND sp.trang_thai <> 'HIDDEN'
      `,
      [id]
    );

    if (!products.length) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy sản phẩm.",
      });
    }

    const activeCampaigns = await getActiveSaleCampaigns();
    const product = applyActiveSaleToProduct(products[0], activeCampaigns);

    await ensureSizeGuideTable(db);

    // Lấy các biến thể, toàn bộ hình ảnh và bảng size tư vấn của sản phẩm
    const [[variants], [images], [sizeGuides]] = await Promise.all([
      db.query(
        `
          SELECT
            b.ma_bien_the,
            b.ma_sp,
            b.ma_mau,
            m.ten_mau,
            m.ma_hex,
            b.ma_size,
            k.ten_size,
            b.sku,
            b.so_luong_ton,
            b.gia_rieng,
            b.trang_thai
          FROM bien_the_san_pham b
          INNER JOIN mau_sac m
            ON b.ma_mau = m.ma_mau
          INNER JOIN kich_thuoc k
            ON b.ma_size = k.ma_size
          WHERE b.ma_sp = ?
            AND b.trang_thai = 1
          ORDER BY b.ma_size, b.ma_mau
        `,
        [id]
      ),
      db.query(
        `
          SELECT
            ma_anh,
            ma_sp,
            url_anh,
            la_anh_chinh,
            thu_tu
          FROM hinh_anh_san_pham
          WHERE ma_sp = ?
          ORDER BY
            la_anh_chinh DESC,
            thu_tu ASC,
            ma_anh ASC
        `,
        [id]
      ),
      db.query(
        `
          SELECT
            b.ma_bang_size,
            b.ma_sp,
            b.ma_size,
            k.ten_size,
            b.chieu_cao_min,
            b.chieu_cao_max,
            b.can_nang_min,
            b.can_nang_max,
            b.vong_nguc,
            b.vong_eo,
            b.ghi_chu
          FROM bang_size_san_pham b
          INNER JOIN kich_thuoc k
            ON b.ma_size = k.ma_size
          WHERE b.ma_sp = ?
          ORDER BY b.ma_size ASC
        `,
        [id]
      ),
    ]);

    return res.json({
      success: true,
      data: {
        ...product,
        variants,
        images,
        sizeGuides,
      },
    });
  } catch (error) {
    console.error("Get product detail error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể tải chi tiết sản phẩm.",
      detail: error.message,
    });
  }
}

// Lấy dữ liệu danh mục cho form quản lý sản phẩm
export async function getProductOptions(req, res) {
  try {
    const [
      [categories],
      [brands],
      [materials],
      [styles],
      [colors],
      [sizes],
    ] = await Promise.all([
      db.query(`
        SELECT ma_dm, ten_dm
        FROM danh_muc
        ORDER BY ma_dm ASC
      `),

      db.query(`
        SELECT ma_thuong_hieu, ten_thuong_hieu
        FROM thuong_hieu
        WHERE trang_thai = 1
        ORDER BY ten_thuong_hieu
      `),

      db.query(`
        SELECT ma_chat_lieu, ten_chat_lieu
        FROM chat_lieu
        ORDER BY ten_chat_lieu
      `),

      db.query(`
        SELECT ma_phong_cach, ten_phong_cach
        FROM phong_cach
        ORDER BY ten_phong_cach
      `),

      db.query(`
        SELECT ma_mau, ten_mau, ma_hex
        FROM mau_sac
        ORDER BY ten_mau
      `),

      db.query(`
        SELECT ma_size, ten_size
        FROM kich_thuoc
        ORDER BY ma_size
      `),
    ]);

    res.json({
      success: true,
      data: {
        categories,
        brands,
        materials,
        styles,
        colors,
        sizes,
      },
    });
  } catch (error) {
    console.error("Get product options error:", error);

    res.status(500).json({
      success: false,
      message: "Không thể lấy dữ liệu cho biểu mẫu sản phẩm.",
    });
  }
}

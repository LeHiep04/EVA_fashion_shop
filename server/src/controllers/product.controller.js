import { getPublicSizeGuides } from "../services/product-size.service.js";
import db from "../config/database.js";
import { readOrderId, serializeOrderId } from "../utils/order-id.js";
import { readStockQuantity, readStockVersion, stockConflict, stockPreconditionRequired } from "../utils/stock-version.js";
import fs from "fs/promises";
import {
  uploadProductImages,
  cleanupUploadedImages,
} from "../services/cloudinary-upload.service.js";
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

    const pricedProducts = applyActiveSaleToProducts(
      products,
      activeCampaigns
    );

    return res.set("Cache-Control", "no-store").json({
      success: true,
      total: pricedProducts.length,
      data: pricedProducts,
    });
  } catch (error) {
    console.error("Get products error:");

    res.status(500).json({
      success: false,
      message: "Không thể lấy danh sách sản phẩm.",

    });
  }
}

// Lấy chi tiết sản phẩm kèm biến thể và hình ảnh

export async function getProductById(req, res) {
  try {
    const { id } = req.params;

    const [products] = await db.query(
      `
        SELECT sp.*, dm.ten_dm
        FROM san_pham sp
        LEFT JOIN danh_muc dm ON sp.ma_dm = dm.ma_dm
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

    const product = applyActiveSaleToProduct(
      products[0],
      activeCampaigns
    );

    const [variantResult, imageResult, sizeGuides] = await Promise.all([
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
        [product.ma_sp]
      ),
      db.query(
        `SELECT ma_anh, url_anh, la_anh_chinh, thu_tu
         FROM hinh_anh_san_pham
         WHERE ma_sp = ?
         ORDER BY la_anh_chinh DESC, thu_tu ASC, ma_anh ASC`,
        [product.ma_sp]
      ),
      getPublicSizeGuides(product.ma_sp),
    ]);
    const [variants] = variantResult;
    const [images] = imageResult;

    return res.set("Cache-Control", "no-store").json({
      success: true,
      data: {
        ...product,
        hinh_anh: images[0]?.url_anh ?? null,
        sizeGuides,
        variants,
        images,
      },
    });
  } catch (error) {
    console.error("Get product detail error:");

    return res.status(500).json({
      success: false,
      message: "Không thể tải chi tiết sản phẩm.",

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
        WHERE trang_thai = 1
        ORDER BY ten_dm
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
    console.error("Get product options error:");

    res.status(500).json({
      success: false,
      message: "Không thể lấy dữ liệu cho biểu mẫu sản phẩm.",
    });
  }
}

function parseSizeGuide(rawSizeGuide) {
  let sizeGuide = [];

  try {
    sizeGuide =
      typeof rawSizeGuide === "string"
        ? JSON.parse(rawSizeGuide || "[]")
        : rawSizeGuide || [];
  } catch {
    throw new Error("Dữ liệu bảng size không hợp lệ.");
  }

  if (!Array.isArray(sizeGuide)) {
    throw new Error("Dữ liệu bảng size phải là một danh sách.");
  }

  const sizeIds = [];

  for (const item of sizeGuide) {
    const sizeId = Number(item.ma_size);

    if (!Number.isInteger(sizeId) || sizeId <= 0) {
      throw new Error("Kích thước trong bảng size không hợp lệ.");
    }

    if (sizeIds.includes(sizeId)) {
      throw new Error("Không được nhập trùng size trong bảng tư vấn.");
    }

    sizeIds.push(sizeId);

    for (const field of [
      "chieu_cao_min",
      "chieu_cao_max",
      "can_nang_min",
      "can_nang_max",
      "vong_nguc",
      "vong_eo",
    ]) {
      const value = item[field];

      if (
        value !== "" &&
        value !== null &&
        value !== undefined &&
        (!Number.isFinite(Number(value)) || Number(value) < 0)
      ) {
        throw new Error(`Thông tin ${field} không hợp lệ.`);
      }
    }

    if (
      item.chieu_cao_min &&
      item.chieu_cao_max &&
      Number(item.chieu_cao_min) > Number(item.chieu_cao_max)
    ) {
      throw new Error("Chiều cao tối thiểu không được lớn hơn tối đa.");
    }

    if (
      item.can_nang_min &&
      item.can_nang_max &&
      Number(item.can_nang_min) > Number(item.can_nang_max)
    ) {
      throw new Error("Cân nặng tối thiểu không được lớn hơn tối đa.");
    }
  }

  return sizeGuide;
}

async function saveProductSizeGuide(connection, productId, sizeGuide) {
  for (const item of sizeGuide) {
    await connection.query(
      `INSERT INTO bang_size_san_pham (
        ma_sp,
        ma_size,
        chieu_cao_min,
        chieu_cao_max,
        can_nang_min,
        can_nang_max,
        vong_nguc,
        vong_eo,
        ghi_chu
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        productId,
        Number(item.ma_size),
        item.chieu_cao_min || null,
        item.chieu_cao_max || null,
        item.can_nang_min || null,
        item.can_nang_max || null,
        item.vong_nguc || null,
        item.vong_eo || null,
        item.ghi_chu?.trim() || null,
      ]
    );
  }
}

// Thêm sản phẩm mới
export async function createProduct(req, res) {
  let connection;
  const uploadedAssetIds = [];

  try {
    const {
      ma_dm,
      ma_thuong_hieu,
      ma_chat_lieu,
      ma_phong_cach,
      ten_sp,
      slug,
      mo_ta,
      huong_dan_bao_quan,
      gia,
      gia_khuyen_mai,
      trang_thai,
      variants,
    } = req.body;
    const sizeGuide = parseSizeGuide(req.body.sizeGuide);
    let imageUrls = [];

    try {
      imageUrls = req.body.imageUrls
        ? JSON.parse(req.body.imageUrls)
        : [];
    } catch {
      return res.status(400).json({
        success: false,
        message: "Danh sách URL ảnh không hợp lệ.",
      });
    }

    if (!Array.isArray(imageUrls)) {
      return res.status(400).json({
        success: false,
        message: "Danh sách URL ảnh không hợp lệ.",
      });
    }

    if (imageUrls.length + (req.files?.length || 0) > 10) {
      return res.status(400).json({
        success: false,
        message: "Mỗi sản phẩm chỉ được có tối đa 10 ảnh mới.",
      });
    }

    for (const url of imageUrls) {
      try {
        const parsedUrl = new URL(url);

        if (!["http:", "https:"].includes(parsedUrl.protocol)) {
          throw new Error();
        }
      } catch {
        return res.status(400).json({
          success: false,
          message: "Có URL ảnh không hợp lệ.",
        });
      }
    }

    let mainImage = null;

    try {
      mainImage = req.body.mainImage
        ? JSON.parse(req.body.mainImage)
        : null;
    } catch {
      return res.status(400).json({
        success: false,
        message: "Thông tin ảnh đại diện không hợp lệ.",
      });
    }

    if (
      mainImage &&
      !["url", "file"].includes(mainImage.type)
    ) {
      return res.status(400).json({
        success: false,
        message: "Ảnh đại diện được chọn không hợp lệ.",
      });
    }

    const files = req.files || [];

    if (mainImage?.type === "url" && !imageUrls.includes(mainImage.url)) {
      return res.status(400).json({
        success: false,
        message: "Không tìm thấy URL ảnh đại diện đã chọn.",
      });
    }

    if (
      mainImage?.type === "file" &&
      (
        !Number.isInteger(mainImage.fileIndex) ||
        mainImage.fileIndex < 0 ||
        mainImage.fileIndex >= files.length
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Không tìm thấy ảnh upload được chọn làm ảnh đại diện.",
      });
    }

    
    if (!ma_dm || !ten_sp?.trim() || !gia) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập danh mục, tên sản phẩm và giá bán.",
      });
    }

    const parsedVariants =
      typeof variants === "string"
        ? JSON.parse(variants)
        : variants;

    if (!Array.isArray(parsedVariants) || parsedVariants.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Sản phẩm cần có ít nhất một biến thể.",
      });
    }

    if (sizeGuide.some(item => !parsedVariants.some(v => v && Number(v.ma_size) === Number(item.ma_size)))) {
      return res.status(400).json({ success: false, message: "Bảng size phải thuộc kích thước của biến thể sản phẩm." });
    }

    const productPrice = Number(gia);

    if (!Number.isFinite(productPrice) || productPrice < 0) {
      return res.status(400).json({
        success: false,
        message: "Giá sản phẩm không hợp lệ.",
      });
    }

    const salePrice =
      gia_khuyen_mai === "" ||
      gia_khuyen_mai === null ||
      gia_khuyen_mai === undefined
        ? null
        : Number(gia_khuyen_mai);

    if (
      salePrice !== null &&
      (!Number.isFinite(salePrice) ||
        salePrice < 0 ||
        salePrice > productPrice)
    ) {
      return res.status(400).json({
        success: false,
        message: "Giá khuyến mãi không hợp lệ.",
      });
    }

    // Kiểm tra SKU trùng trong danh sách biến thể
    const skuList = parsedVariants.map((variant) =>
      variant.sku.trim().toUpperCase()
    );

    if (new Set(skuList).size !== skuList.length) {
      return res.status(400).json({
        success: false,
        message: "SKU của các biến thể không được trùng nhau.",
      });
    }
    // Kiểm tra biến thể
    for (const variant of parsedVariants) {
      if (
        !variant.ma_mau ||
        !variant.ma_size ||
        !variant.sku?.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Thông tin màu sắc, kích thước và SKU không được để trống.",
        });
      }

      const stock = readStockQuantity(variant.so_luong_ton ?? 0);

      if (stock === null) {
        return res.status(400).json({
          success: false,
          message: "Số lượng tồn kho không hợp lệ.",
        });
      }

      if (
        variant.gia_rieng !== null &&
        variant.gia_rieng !== undefined &&
        variant.gia_rieng !== ""
      ) {
        const variantPrice = Number(variant.gia_rieng);

        if (!Number.isFinite(variantPrice) || variantPrice < 0) {
          return res.status(400).json({
            success: false,
            message: "Giá riêng của biến thể không hợp lệ.",
          });
        }
      }
    }
    
    connection = await db.getConnection();
    await connection.beginTransaction();

    // Tạo sản phẩm
    const [productResult] = await connection.query(
      `
        INSERT INTO san_pham (
          ma_dm,
          ma_thuong_hieu,
          ma_chat_lieu,
          ma_phong_cach,
          ten_sp,
          slug,
          mo_ta,
          huong_dan_bao_quan,
          gia,
          gia_khuyen_mai,
          trang_thai
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        Number(ma_dm),
        ma_thuong_hieu || null,
        ma_chat_lieu || null,
        ma_phong_cach || null,
        ten_sp.trim(),
        slug?.trim(),
        mo_ta || null,
        huong_dan_bao_quan || null,
        productPrice,
        salePrice,
        trang_thai || "NEW",
      ]
    );

    const productId = productResult.insertId;

    const uploadedImages = await uploadProductImages(
      files,
      uploadedAssetIds
    );

    const allNewImages = [
      ...imageUrls.map((url) => ({
        url,
        type: "url",
      })),
      ...uploadedImages,
    ];


    let mainImageIndex = 0;

    if (mainImage?.type === "url") {
      mainImageIndex = allNewImages.findIndex(
        (image) =>
          image.type === "url" && image.url === mainImage.url
      );
    }

    if (mainImage?.type === "file") {
      mainImageIndex = allNewImages.findIndex(
        (image) =>
          image.type === "file" &&
          image.fileIndex === mainImage.fileIndex
      );
    }

    // Lưu ảnh vào database
    for (let i = 0; i < allNewImages.length; i++) {
      await connection.query(
        `
          INSERT INTO hinh_anh_san_pham
          (ma_sp, url_anh, la_anh_chinh, thu_tu)
          VALUES (?, ?, ?, ?)
        `,
        [
          productId,
          allNewImages[i].url,
          i === mainImageIndex ? 1 : 0,
          i + 1,
        ]
      );
    }

    // Lưu các biến thể
    for (const variant of parsedVariants) {
      await connection.query(
        `
          INSERT INTO bien_the_san_pham (
            ma_sp,
            ma_mau,
            ma_size,
            sku,
            so_luong_ton,
            gia_rieng,
            trang_thai
          )
          VALUES (?, ?, ?, ?, ?, ?, 1)
        `,
        [
          productId,
          Number(variant.ma_mau),
          Number(variant.ma_size),
          variant.sku.trim(),
          Number(variant.so_luong_ton ?? 0),
          variant.gia_rieng === "" ||
          variant.gia_rieng === null ||
          variant.gia_rieng === undefined
            ? null
            : Number(variant.gia_rieng),
        ]
      );
    }
    // Lưu bảng size tư vấn
    await saveProductSizeGuide(connection, productId, sizeGuide);
    await connection.commit();

    res.status(201).json({
      success: true,
      message: "Thêm sản phẩm thành công.",
      data: {
        ma_sp: productId,
        ten_sp: ten_sp.trim(),
      },
    });
  } catch (error) {
    if (connection) {
      await connection.rollback();
    }


    await cleanupUploadedImages(uploadedAssetIds);

    console.error("Create product error:");

    res.status(500).json({
      success: false,
      message: "Không thể thêm sản phẩm.",

    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

export async function getAdminProductById(req, res) {
  try {
    const { id } = req.params;

    const [products] = await db.query(
      `SELECT * FROM san_pham WHERE ma_sp = ?`,
      [id]
    );

    if (!products.length) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy sản phẩm.",
      });
    }

    const [
      [variants],
      [images],
      [sizeGuides],
    ] = await Promise.all([
      // Lấy biến thể sản phẩm
      db.query(
        `SELECT
          CAST(b.ma_bien_the AS CHAR) AS ma_bien_the,
          b.ma_sp,
          b.ma_mau,
          m.ten_mau,
          m.ma_hex,
          b.ma_size,
          k.ten_size,
          b.sku,
          b.so_luong_ton,
          CAST(b.stock_version AS CHAR) AS stock_version,
          b.gia_rieng,
          b.trang_thai
        FROM bien_the_san_pham b
        INNER JOIN mau_sac m ON b.ma_mau = m.ma_mau
        INNER JOIN kich_thuoc k ON b.ma_size = k.ma_size
        WHERE b.ma_sp = ?
        ORDER BY b.ma_bien_the`,
        [id]
      ),

      // Lấy hình ảnh sản phẩm
      db.query(
        `SELECT ma_anh, ma_sp, url_anh, la_anh_chinh, thu_tu
        FROM hinh_anh_san_pham
        WHERE ma_sp = ?
        ORDER BY la_anh_chinh DESC, thu_tu ASC`,
        [id]
      ),

      // Lấy bảng size tư vấn
      db.query(
        `SELECT
          bs.ma_bang_size,
          bs.ma_sp,
          bs.ma_size,
          k.ten_size,
          bs.chieu_cao_min,
          bs.chieu_cao_max,
          bs.can_nang_min,
          bs.can_nang_max,
          bs.vong_nguc,
          bs.vong_eo,
          bs.ghi_chu
        FROM bang_size_san_pham bs
        INNER JOIN kich_thuoc k ON bs.ma_size = k.ma_size
        WHERE bs.ma_sp = ?
        ORDER BY bs.ma_size`,
        [id]
      ),
    ]);

    res.json({
      success: true,
      data: {
        ...products[0],
        variants: variants.map(variant => ({ ...variant, ma_bien_the: serializeOrderId(variant.ma_bien_the) })),
        images,
        sizeGuides,
      },
    });
  } catch (error) {
    console.error("Get admin product detail error:");

    res.status(500).json({
      success: false,
      message: "Không thể tải chi tiết sản phẩm.",

    });
  }
}


export async function updateProduct(req, res) {
  let connection;
  let transactionStarted = false;
  const uploadedAssetIds = [];

  try {
    const { id } = req.params;
    const {
      ma_dm,
      ma_thuong_hieu,
      ma_chat_lieu,
      ma_phong_cach,
      ten_sp,
      slug,
      mo_ta,
      huong_dan_bao_quan,
      gia,
      gia_khuyen_mai,
      trang_thai,
    } = req.body;
    let imageUrls = [];

    try {
      imageUrls = req.body.imageUrls
        ? JSON.parse(req.body.imageUrls)
        : [];
    } catch {
      return res.status(400).json({
        success: false,
        message: "Danh sách URL ảnh không hợp lệ.",
      });
    }

    if (!Array.isArray(imageUrls)) {
      return res.status(400).json({
        success: false,
        message: "Danh sách URL ảnh không hợp lệ.",
      });
    }

    if (imageUrls.length + (req.files?.length || 0) > 10) {
      return res.status(400).json({
        success: false,
        message: "Mỗi sản phẩm chỉ được có tối đa 10 ảnh mới.",
      });
    }

    for (const url of imageUrls) {
      try {
        const parsedUrl = new URL(url);

        if (!["http:", "https:"].includes(parsedUrl.protocol)) {
          throw new Error();
        }
      } catch {
        return res.status(400).json({
          success: false,
          message: "Có URL ảnh không hợp lệ.",
        });
      }
    }
    const variants = JSON.parse(req.body.variants || "[]");
    const removedVersions = JSON.parse(req.body.removedStockVersions || "[]");
    const existingImageIds = JSON.parse(
      req.body.existingImageIds || "[]"
    );
    const sizeGuide = parseSizeGuide(req.body.sizeGuide);
    let mainImage = null;

    try {
      mainImage = req.body.mainImage
        ? JSON.parse(req.body.mainImage)
        : null;
    } catch {
      return res.status(400).json({
        success: false,
        message: "Thông tin ảnh đại diện không hợp lệ.",
      });
    }

    if (
      mainImage &&
      !["existing", "url", "file"].includes(mainImage.type)
    ) {
      return res.status(400).json({
        success: false,
        message: "Loại ảnh đại diện không hợp lệ.",
      });
    }


    if (!ma_dm || !ten_sp?.trim() || !gia) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập tên, danh mục và giá sản phẩm.",
      });
    }

    if (!Number.isFinite(Number(gia)) || Number(gia) <= 0) {
      return res.status(400).json({
        success: false,
        message: "Giá bán không hợp lệ.",
      });
    }

    if (
      gia_khuyen_mai &&
      (
        !Number.isFinite(Number(gia_khuyen_mai)) ||
        Number(gia_khuyen_mai) <= 0 ||
        Number(gia_khuyen_mai) >= Number(gia)
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Giá khuyến mãi phải nhỏ hơn giá bán.",
      });
    }

    if (!Array.isArray(variants) || variants.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Sản phẩm cần có ít nhất một biến thể.",
      });
    }
    if (!Array.isArray(removedVersions) || removedVersions.some(entry => !Array.isArray(entry) ||
      entry.length !== 2 || !readOrderId(entry[0]) || readStockVersion(entry[1]) === null)) {
      throw stockPreconditionRequired();
    }

    if (sizeGuide.some(item => !variants.some(v => v && Number(v.ma_size) === Number(item.ma_size)))) {
      return res.status(400).json({ success: false, message: "Bảng size phải thuộc kích thước của biến thể sản phẩm." });
    }

    if (!Array.isArray(existingImageIds)) {
      return res.status(400).json({
        success: false,
        message: "Danh sách hình ảnh không hợp lệ.",
      });
    }

    if (
      variants.some(
        (variant) =>
          !variant ||
          typeof variant.sku !== "string" ||
          !variant.sku.trim()
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "SKU của biến thể không hợp lệ.",
      });
    }

    // Kiểm tra SKU trùng trong danh sách biến thể
    const skuList = variants.map((variant) =>
      variant.sku.trim().toUpperCase()
    );

    if (new Set(skuList).size !== skuList.length) {
      return res.status(400).json({
        success: false,
        message: "SKU của các biến thể không được trùng nhau.",
      });
    }
    const duplicateVariant = variants.some((variant, index) =>
      variants.some(
        (other, otherIndex) =>
          index !== otherIndex &&
          String(variant.ma_mau) === String(other.ma_mau) &&
          String(variant.ma_size) === String(other.ma_size)
      )
    );

    if (duplicateVariant) {
      return res.status(400).json({
        success: false,
        message: "Không được tạo hai biến thể trùng màu và kích thước.",
      });
    }

    for (const variant of variants) {
      if (
        !variant.ma_mau ||
        !variant.ma_size ||
        !variant.sku?.trim() ||
        (variant.ma_bien_the != null && !readOrderId(variant.ma_bien_the)) ||
        ((variant.ma_bien_the == null || Object.hasOwn(variant, "so_luong_ton")) &&
          readStockQuantity(variant.so_luong_ton) === null) ||
        (
          variant.gia_rieng !== "" &&
          variant.gia_rieng !== null &&
          (
            !Number.isFinite(Number(variant.gia_rieng)) ||
            Number(variant.gia_rieng) < 0
          )
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Thông tin biến thể không hợp lệ.",
        });
      }
    }
    connection = await db.getConnection();
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();
    transactionStarted = true;

    // Kiểm tra sản phẩm tồn tại
    const [products] = await connection.query(
      `SELECT ma_sp FROM san_pham WHERE ma_sp = ?`,
      [id]
    );

    if (!products.length) {
      await connection.rollback();

      return res.status(404).json({
        success: false,
        message: "Không tìm thấy sản phẩm.",
      });
    }
    // Only replace size data when explicitly supplied by the admin form.
    if (req.body.sizeGuide !== undefined) {
      await connection.query(`DELETE FROM bang_size_san_pham WHERE ma_sp = ?`, [id]);
      await saveProductSizeGuide(connection, id, sizeGuide);
    }
    // Cập nhật thông tin cơ bản
    await connection.query(
      `UPDATE san_pham
       SET
         ma_dm = ?,
         ma_thuong_hieu = ?,
         ma_chat_lieu = ?,
         ma_phong_cach = ?,
         ten_sp = ?,
         slug = ?,
         mo_ta = ?,
         huong_dan_bao_quan = ?,
         gia = ?,
         gia_khuyen_mai = ?,
         trang_thai = ?,
         ngay_cap_nhat = CURRENT_TIMESTAMP
       WHERE ma_sp = ?`,
      [
        ma_dm,
        ma_thuong_hieu || null,
        ma_chat_lieu || null,
        ma_phong_cach || null,
        ten_sp.trim(),
        slug,
        mo_ta || null,
        huong_dan_bao_quan || null,
        gia,
        gia_khuyen_mai || null,
        trang_thai || "NEW",
        id,
      ]
    );

    // Lấy biến thể hiện có và kiểm tra lịch sử đơn hàng
    const [oldVariants] = await connection.execute(
      `SELECT
        CAST(b.ma_bien_the AS CHAR) AS ma_bien_the,
        b.sku,
        CAST(b.stock_version AS CHAR) AS stock_version
      FROM bien_the_san_pham b
      WHERE b.ma_sp = ? ORDER BY b.ma_bien_the FOR UPDATE`,
      [id]
    );

    const existing = new Map(oldVariants.map(variant => [variant.ma_bien_the, variant]));
    const keptVariantIds = new Set();
    for (const variant of variants) {
      if (variant.ma_bien_the == null) continue;
      const variantId = readOrderId(variant.ma_bien_the);
      const current = existing.get(variantId);
      if (!current || keptVariantIds.has(variantId)) throw stockConflict();
      if (Object.hasOwn(variant, "so_luong_ton")) {
        const version = readStockVersion(variant.stock_version);
        if (version === null) throw stockPreconditionRequired();
        if (current.stock_version !== version) throw stockConflict();
      }
      keptVariantIds.add(variantId);
    }
    const removalVersions = new Map(removedVersions.map(([variant, version]) => [readOrderId(variant), readStockVersion(version)]));
    const removedVariants = oldVariants.filter(variant => !keptVariantIds.has(variant.ma_bien_the));
    if (removedVariants.some(variant => removalVersions.get(variant.ma_bien_the) !== variant.stock_version)) throw stockConflict();

    await connection.query(
      `
        UPDATE bien_the_san_pham
        SET sku = CONCAT(
          '__TMP_',
          ma_bien_the,
          '_',
          REPLACE(UUID(), '-', '')
        )
        WHERE ma_sp = ?
      `,
      [id]
    );

    for (const variant of variants) {
      const variantId = variant.ma_bien_the == null ? null : readOrderId(variant.ma_bien_the);
      const changesStock = Object.hasOwn(variant, "so_luong_ton");

      const values = [
        variant.ma_mau,
        variant.ma_size,
        variant.sku.trim(),
        variant.gia_rieng === "" || variant.gia_rieng == null
          ? null
          : Number(variant.gia_rieng),
      ];

      if (variantId) {
        await connection.query(
          `UPDATE bien_the_san_pham
           SET
             ma_mau = ?,
             ma_size = ?,
             sku = ?,
             gia_rieng = ?${changesStock ? ", so_luong_ton = ?" : ""}
           WHERE ma_bien_the = CAST(? AS UNSIGNED) AND ma_sp = ?`,
          [...values, ...(changesStock ? [readStockQuantity(variant.so_luong_ton)] : []), variantId, id]
        );
      } else {
        await connection.query(
          `INSERT INTO bien_the_san_pham
           (
             ma_sp, ma_mau, ma_size,
             sku, gia_rieng, so_luong_ton, trang_thai
           )
           VALUES (?, ?, ?, ?, ?, ?, 1)`,
          [id, ...values, readStockQuantity(variant.so_luong_ton)]
        );
      }
    }
    
    // Xử lý các biến thể bị loại khỏi biểu mẫu
    for (const variant of removedVariants) {
      const variantId = variant.ma_bien_the;
      const [[orderItem]] = await connection.execute(
        "SELECT 1 FROM chi_tiet_don_hang WHERE ma_bien_the = CAST(? AS UNSIGNED) LIMIT 1", [variantId]);
      if (orderItem) {
        // Biến thể đã có đơn hàng: giữ lại SKU cũ và ngừng kinh doanh
        const oldSku = variant.sku;

        // Không cho phép SKU của biến thể mới trùng SKU lịch sử
        const skuConflict = skuList.some(
          (sku) => sku === String(oldSku).trim().toUpperCase()
        );

        if (skuConflict) {
          const error = new Error(
            `SKU ${oldSku} thuộc biến thể đã có đơn hàng và không thể sử dụng lại.`
          );
          error.status = 409;
          throw error;
        }

        await connection.query(
          `UPDATE bien_the_san_pham
          SET sku = ?, trang_thai = 0
          WHERE ma_bien_the = CAST(? AS UNSIGNED) AND ma_sp = ?`,
          [oldSku, variantId, id]
        );
      } else {
        // Biến thể chưa có đơn hàng: được phép xóa
        await connection.query(
          `DELETE FROM bien_the_san_pham
          WHERE ma_bien_the = CAST(? AS UNSIGNED) AND ma_sp = ?`,
          [variantId, id]
        );
      }
    }

    // Lấy ảnh hiện có
    const [oldImages] = await connection.query(
      `SELECT ma_anh, url_anh, la_anh_chinh, thu_tu
      FROM hinh_anh_san_pham
      WHERE ma_sp = ?`,
      [id]
    );

    const validImageIds = existingImageIds
      .map(Number)
      .filter((imageId) =>
        oldImages.some(
          (image) => Number(image.ma_anh) === imageId
        )
      );
      
      const files = req.files || [];

      if (
        mainImage?.type === "existing" &&
        (
          !Number.isInteger(Number(mainImage.id)) ||
          !validImageIds.includes(Number(mainImage.id))
        )
      ) {
        await connection.rollback();

        return res.status(400).json({
          success: false,
          message: "Ảnh cũ được chọn làm đại diện không tồn tại.",
        });
      }

      if (
        mainImage?.type === "url" &&
        !imageUrls.includes(mainImage.url)
      ) {
        await connection.rollback();

        return res.status(400).json({
          success: false,
          message: "Không tìm thấy URL ảnh đại diện đã chọn.",
        });
      }

      if (
        mainImage?.type === "file" &&
        (
          !Number.isInteger(mainImage.fileIndex) ||
          mainImage.fileIndex < 0 ||
          mainImage.fileIndex >= files.length
        )
      ) {
        await connection.rollback();

        return res.status(400).json({
          success: false,
          message: "Không tìm thấy ảnh upload được chọn làm đại diện.",
        });
      }
      // Kiểm tra tổng số ảnh sau khi cập nhật
      const totalImages =
        validImageIds.length +
        imageUrls.length +
        (req.files?.length || 0);

      if (totalImages > 10) {
        await connection.rollback();

        return res.status(400).json({
          success: false,
          message: "Mỗi sản phẩm chỉ được có tối đa 10 hình ảnh.",
        });
      }

    // Xóa ảnh bị loại khỏi biểu mẫu
    const removedImages = oldImages.filter(
      (image) =>
        !validImageIds.includes(Number(image.ma_anh))
    );

    if (validImageIds.length) {
      const placeholders = validImageIds.map(() => "?").join(",");

      await connection.query(
        `DELETE FROM hinh_anh_san_pham
         WHERE ma_sp = ?
         AND ma_anh NOT IN (${placeholders})`,
        [id, ...validImageIds]
      );
    } else {
      await connection.query(
        `DELETE FROM hinh_anh_san_pham WHERE ma_sp = ?`,
        [id]
      );
    }

    
    // Upload ảnh mới từ máy lên Cloudinary
    const uploadedImages = await uploadProductImages(
      files,
      uploadedAssetIds
    );

    const allNewImages = [
      ...imageUrls.map((url) => ({
        url,
        type: "url",
      })),
      ...uploadedImages,
    ];

    const [maxOrder] = await connection.query(
      `SELECT COALESCE(MAX(thu_tu), 0) AS max_order
      FROM hinh_anh_san_pham
      WHERE ma_sp = ?`,
      [id]
    );

    let imageOrder = Number(maxOrder[0].max_order);

    // Lưu ảnh mới và ghi nhận ID ảnh vừa tạo
    const insertedImages = [];

    for (const image of allNewImages) {
      imageOrder++;

      const [result] = await connection.query(
        `INSERT INTO hinh_anh_san_pham
        (ma_sp, url_anh, la_anh_chinh, thu_tu)
        VALUES (?, ?, 0, ?)`,
        [id, image.url, imageOrder]
      );

      insertedImages.push({
        ma_anh: Number(result.insertId),
        ...image,
      });
    }

    // Xác định ID ảnh được chọn làm đại diện
    let selectedMainImageId = null;

    if (mainImage?.type === "existing") {
      selectedMainImageId = Number(mainImage.id);
    }

    if (mainImage?.type === "url") {
      const selectedImage = insertedImages.find(
        (image) =>
          image.type === "url" &&
          image.url === mainImage.url
      );

      selectedMainImageId = selectedImage?.ma_anh ?? null;
    }

    if (mainImage?.type === "file") {
      const selectedImage = insertedImages.find(
        (image) =>
          image.type === "file" &&
          image.fileIndex === mainImage.fileIndex
      );

      selectedMainImageId = selectedImage?.ma_anh ?? null;
    }


    if (!selectedMainImageId) {
      const oldMainImage = oldImages.find(
        (image) =>
          Number(image.la_anh_chinh) === 1 &&
          validImageIds.includes(Number(image.ma_anh))
      );

      selectedMainImageId = oldMainImage
        ? Number(oldMainImage.ma_anh)
        : null;
    }

    // Lấy danh sách ảnh hiện tại
    const [allImages] = await connection.query(
      `SELECT ma_anh
      FROM hinh_anh_san_pham
      WHERE ma_sp = ?
      ORDER BY thu_tu ASC`,
      [id]
    );

    if (
      !selectedMainImageId ||
      !allImages.some(
        (image) =>
          Number(image.ma_anh) === selectedMainImageId
      )
    ) {
      selectedMainImageId = allImages.length
        ? Number(allImages[0].ma_anh)
        : null;
    }

    // Đặt tất cả ảnh về ảnh phụ
    await connection.query(
      `UPDATE hinh_anh_san_pham
      SET la_anh_chinh = 0
      WHERE ma_sp = ?`,
      [id]
    );

    // Chỉ chọn duy nhất một ảnh đại diện
    if (selectedMainImageId) {
      await connection.query(
        `UPDATE hinh_anh_san_pham
        SET la_anh_chinh = 1
        WHERE ma_sp = ? AND ma_anh = ?`,
        [id, selectedMainImageId]
      );
    }
    await connection.commit();
    transactionStarted = false;

    res.json({
      success: true,
      message: "Cập nhật sản phẩm thành công.",
    });
  } catch (error) {
    if (connection && transactionStarted) {
      await connection.rollback();
      transactionStarted = false;
    }


    await cleanupUploadedImages(uploadedAssetIds);

    console.error("Update product error:");

    const statusCode =
      error.status ||
      (error.code === "ER_DUP_ENTRY" ? 409 : 500);

    res.status(statusCode).json({
      success: false,
      ...(["STOCK_VERSION_CONFLICT", "STOCK_VERSION_REQUIRED"].includes(error.code) && { code: error.code }),
      message:
        error.status === 409 || error.code === "STOCK_VERSION_REQUIRED"
          ? error.message
          : error.code === "ER_DUP_ENTRY"
            ? "Slug hoặc SKU đã tồn tại. Vui lòng kiểm tra lại."
            : "Không thể cập nhật sản phẩm.",
    });
  } finally {
    connection?.release();
  }
}
// Xóa mềm sản phẩm
export const hideProduct = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [result] = await db.query(
      `UPDATE san_pham
       SET trang_thai = 'HIDDEN',
           ngay_cap_nhat = NOW()
       WHERE ma_sp = ?`,
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy sản phẩm.",
      });
    }

    return res.json({
      success: true,
      message: "Đã ẩn sản phẩm thành công.",
    });
  } catch (error) {
    next(error);
  }
};
export const restoreProduct = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [result] = await db.query(
      `UPDATE san_pham
       SET trang_thai = 'ON_SALE',
           ngay_cap_nhat = NOW()
       WHERE ma_sp = ?
       AND trang_thai = 'HIDDEN'`,
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy sản phẩm đã ẩn.",
      });
    }

    return res.json({
      success: true,
      message: "Khôi phục sản phẩm thành công.",
    });
  } catch (error) {
    next(error);
  }
};
// Lấy toàn bộ sản phẩm cho trang quản trị
export const getAdminProducts = async (req, res, next) => {
  try {
    const [products] = await db.query(`
      SELECT
        sp.*,
        ha.url_anh AS hinh_anh
      FROM san_pham sp
      LEFT JOIN hinh_anh_san_pham ha
        ON ha.ma_sp = sp.ma_sp
        AND ha.la_anh_chinh = 1
      ORDER BY sp.ngay_tao DESC
    `);

    return res.json({
      success: true,
      data: products,
    });
  } catch (error) {
    next(error);
  }
};
export const quickCreateOption = async (req, res, next) => {
  try {
    const { type, name } = req.body || {};

    const cleanName = typeof name === "string" ? name.trim() : "";

    if (!cleanName) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập tên cần tạo.",
      });
    }

    let resultId;
    let fieldId;
    let fieldName;

    switch (type) {
      case "category": {
        const [result] = await db.query(
          `INSERT INTO danh_muc (ten_dm, trang_thai)
           VALUES (?, 1)`,
          [cleanName]
        );

        resultId = result.insertId;
        fieldId = "ma_dm";
        fieldName = "ten_dm";
        break;
      }

      case "brand": {
        const [result] = await db.query(
          `INSERT INTO thuong_hieu (ten_thuong_hieu, trang_thai)
           VALUES (?, 1)`,
          [cleanName]
        );

        resultId = result.insertId;
        fieldId = "ma_thuong_hieu";
        fieldName = "ten_thuong_hieu";
        break;
      }

      case "material": {
        const [result] = await db.query(
          `INSERT INTO chat_lieu (ten_chat_lieu)
           VALUES (?)`,
          [cleanName]
        );

        resultId = result.insertId;
        fieldId = "ma_chat_lieu";
        fieldName = "ten_chat_lieu";
        break;
      }

      case "style": {
        const [result] = await db.query(
          `INSERT INTO phong_cach (ten_phong_cach)
           VALUES (?)`,
          [cleanName]
        );

        resultId = result.insertId;
        fieldId = "ma_phong_cach";
        fieldName = "ten_phong_cach";
        break;
      }

      default:
        return res.status(400).json({
          success: false,
          message: "Loại thuộc tính không hợp lệ.",
        });
    }

    return res.status(201).json({
      success: true,
      message: "Tạo mới thuộc tính thành công.",
      data: {
        [fieldId]: resultId,
        [fieldName]: cleanName,
      },
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Tên này đã tồn tại trong hệ thống.",
      });
    }

    if (error.code === "ER_DATA_TOO_LONG") {
      return res.status(400).json({
        success: false,
        message: "Tên thuộc tính quá dài.",
      });
    }

    next(error);
  }
};

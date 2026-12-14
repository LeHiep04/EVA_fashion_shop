/**
 * [File]: product-sale.service.js
 * [Khu vực]: Backend Service Sale
 * [Mô tả]: Áp dụng tự động chiến dịch Voucher/Flash Sale đang chạy lên giá sản phẩm
 * [Hàm / Thành phần chính]: getActiveSaleCampaigns, applyActiveSaleToProduct, originalPrice, discountVal, maxDiscount, salePrice, applyActiveSaleToProducts
 */
import db from "../config/database.js";

/**
 * Lấy danh sách các chương trình Sale đang có hiệu lực trong thời điểm hiện tại
 */
export async function getActiveSaleCampaigns() {
  const [campaigns] = await db.query(
    `
      SELECT
        ma_voucher,
        ma_code,
        ten_voucher,
        loai_giam,
        gia_tri_giam,
        giam_toi_da,
        is_flash_sale,
        pham_vi_ap_dung,
        ma_dm_ap_dung
      FROM voucher
      WHERE trang_thai = 1
        AND ngay_bat_dau <= NOW()
        AND ngay_ket_thuc >= NOW()
        AND da_su_dung < so_luong
      ORDER BY is_flash_sale DESC, gia_tri_giam DESC
    `
  );
  return campaigns;
}

/**
 * Tính toán giá khuyến mãi tự động cho một sản phẩm dựa trên các chiến dịch Sale đang chạy.
 * Ưu tiên:
 * 1. Nếu sản phẩm đã được cài gia_khuyen_mai thủ công trong san_pham -> dùng giá đó nếu hợp lệ.
 * 2. Ngược lại, tìm chiến dịch Sale đang chạy (ưu tiên chiến dịch dành riêng cho danh mục của sản phẩm, rồi đến chiến dịch toàn shop).
 * 3. Nếu tìm thấy chiến dịch, tính giá sale = gia - discount.
 * 4. Nếu không có chiến dịch nào, gia_khuyen_mai = null.
 */
export function applyActiveSaleToProduct(product, activeCampaigns) {
  if (!product) return product;

  // Nếu sản phẩm đã có gia_khuyen_mai hợp lệ (nhỏ hơn giá gốc) được set riêng
  const originalPrice = Number(product.gia);
  if (
    product.gia_khuyen_mai !== null &&
    product.gia_khuyen_mai !== undefined &&
    Number(product.gia_khuyen_mai) > 0 &&
    Number(product.gia_khuyen_mai) < originalPrice
  ) {
    return {
      ...product,
      gia_khuyen_mai: Number(product.gia_khuyen_mai),
      sale_campaign: null,
    };
  }

  if (!activeCampaigns || activeCampaigns.length === 0) {
    return {
      ...product,
      gia_khuyen_mai: null,
      sale_campaign: null,
    };
  }

  // Tìm campaign phù hợp: ưu tiên campaign CATEGORY khớp ma_dm trước, rồi đến ALL
  let matchedCampaign = activeCampaigns.find(
    (c) => c.pham_vi_ap_dung === "CATEGORY" && Number(c.ma_dm_ap_dung) === Number(product.ma_dm)
  );

  if (!matchedCampaign) {
    matchedCampaign = activeCampaigns.find((c) => c.pham_vi_ap_dung === "ALL");
  }

  if (!matchedCampaign) {
    return {
      ...product,
      gia_khuyen_mai: null,
      sale_campaign: null,
    };
  }

  let discount = 0;
  const discountVal = Number(matchedCampaign.gia_tri_giam);
  const maxDiscount = Number(matchedCampaign.giam_toi_da) || Infinity;

  if (matchedCampaign.loai_giam === "PERCENT") {
    discount = (originalPrice * discountVal) / 100;
    if (discount > maxDiscount) {
      discount = maxDiscount;
    }
  } else {
    discount = Math.min(discountVal, originalPrice);
  }

  discount = Math.round(discount);
  const salePrice = Math.max(0, originalPrice - discount);

  return {
    ...product,
    gia_khuyen_mai: salePrice < originalPrice ? salePrice : null,
    sale_campaign: {
      ma_code: matchedCampaign.ma_code,
      ten_voucher: matchedCampaign.ten_voucher,
      loai_giam: matchedCampaign.loai_giam,
      gia_tri_giam: discountVal,
    },
  };
}

/**
 * Áp dụng tính giá Sale cho một mảng sản phẩm
 */
export function applyActiveSaleToProducts(products, activeCampaigns) {
  return products.map((p) => applyActiveSaleToProduct(p, activeCampaigns));
}

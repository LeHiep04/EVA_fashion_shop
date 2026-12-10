import db from "../config/database.js";
import { compareUnsignedIds } from "../utils/order-id.js";
import { formatCents, readCents, roundDiscountCents } from "../utils/banking-money.js";

/**
 * Lấy danh sách các chương trình Sale đang có hiệu lực trong thời điểm hiện tại
 */
async function getSaleCampaigns(connection, includeUpcoming = false, exact = false) {
  const [campaigns] = await connection.query(
    `
      SELECT
        ${exact ? "CAST(v.ma_voucher AS CHAR) AS ma_voucher" : "v.ma_voucher"}, ma_code, ten_voucher, loai_giam, gia_tri_giam,
        don_toi_thieu, giam_toi_da, is_flash_sale, pham_vi_ap_dung, ma_dm_ap_dung,
        so_luong, da_su_dung,
        dm.ten_dm,
        UNIX_TIMESTAMP(ngay_bat_dau) * 1000 AS starts_at,
        UNIX_TIMESTAMP(ngay_ket_thuc) * 1000 AS ends_at,
        UNIX_TIMESTAMP(NOW(3)) * 1000 AS server_time
      FROM voucher v
      LEFT JOIN danh_muc dm ON dm.ma_dm = v.ma_dm_ap_dung
      WHERE v.trang_thai = 1
        AND is_flash_sale = 1
        ${includeUpcoming ? "AND ngay_bat_dau < ngay_ket_thuc" : "AND ngay_bat_dau <= NOW()"}
        AND ngay_ket_thuc > NOW()
        AND da_su_dung < so_luong
      ORDER BY gia_tri_giam DESC, v.ma_voucher ASC
    `
  );
  return campaigns;
}

export function getActiveSaleCampaigns(connection = db, exact = false) {
  return getSaleCampaigns(connection, false, exact);
}

export async function getFlashSaleSchedule() {
  const campaigns = await getSaleCampaigns(db, true);
  const serverTime = Number(campaigns[0]?.server_time ?? Date.now());
  const byStart = [...campaigns].sort((a, b) =>
    Number(a.starts_at) - Number(b.starts_at) || a.ma_voucher - b.ma_voucher
  );
  const active = campaigns.filter((sale) => Number(sale.starts_at) <= serverTime);
  const sale = byStart.find((campaign) => Number(campaign.starts_at) <= serverTime)
    ?? byStart[0];
  const nextChange = Math.min(...campaigns.map((campaign) =>
    Number(campaign.starts_at) > serverTime ? Number(campaign.starts_at) : Number(campaign.ends_at)
  ));

  return {
    data: sale ? {
      ...sale,
      luot_con_lai: Number(sale.so_luong) - Number(sale.da_su_dung),
      ngay_bat_dau: new Date(Number(sale.starts_at)).toISOString(),
      ngay_ket_thuc: new Date(Number(sale.ends_at)).toISOString(),
      is_running: Number(sale.starts_at) <= serverTime,
      is_upcoming: Number(sale.starts_at) > serverTime,
      target_timestamp: Number(sale.starts_at) <= serverTime ? Number(sale.ends_at) : Number(sale.starts_at),
      remaining_ms: (Number(sale.starts_at) <= serverTime ? Number(sale.ends_at) : Number(sale.starts_at)) - serverTime,
    } : null,
    server_time: serverTime,
    next_change_at: Number.isFinite(nextChange) ? nextChange : null,
    price_version: JSON.stringify(active.map((campaign) => [
      campaign.ma_voucher, campaign.ma_code, campaign.ten_voucher, campaign.loai_giam,
      campaign.gia_tri_giam, campaign.giam_toi_da, campaign.pham_vi_ap_dung, campaign.ma_dm_ap_dung,
    ])),
    quota_version: JSON.stringify(active.map(({ ma_voucher, so_luong, da_su_dung }) => [
      ma_voucher, so_luong, da_su_dung,
    ])),
  };
}

export function groupFlashSaleQuantities(items) {
  const quantities = new Map();
  for (const { ma_flash_sale, so_luong } of items) {
    if (ma_flash_sale != null) {
      quantities.set(ma_flash_sale, (quantities.get(ma_flash_sale) ?? 0) + Number(so_luong));
    }
  }
  return quantities;
}

export async function lockVoucherRows(connection, ids, exact = false) {
  // Dùng cùng thứ tự khóa cho Flash Sale và voucher thường ở checkout/hủy đơn.
  const sortedIds = [...new Set(ids)].sort(exact ? compareUnsignedIds : (a, b) => a - b);
  for (const id of sortedIds) {
    await connection.query("SELECT ma_voucher FROM voucher WHERE ma_voucher = CAST(? AS UNSIGNED) FOR UPDATE", [id]);
  }
}

export function hasProductPromotion(product, exact = false) {
  if (exact) {
    const price = readCents(product.gia), promo = readCents(product.gia_khuyen_mai);
    return price !== null && promo !== null && promo > 0n && promo < price;
  }
  return Number(product.gia_khuyen_mai) > 0 && Number(product.gia_khuyen_mai) < Number(product.gia);
}

/**
 * Tính toán giá khuyến mãi tự động cho một sản phẩm dựa trên các chiến dịch Sale đang chạy.
 * Ưu tiên:
 * 1. Nếu sản phẩm đã được cài gia_khuyen_mai thủ công trong san_pham -> dùng giá đó nếu hợp lệ.
 * 2. Ngược lại, tìm chiến dịch Sale đang chạy (ưu tiên chiến dịch dành riêng cho danh mục của sản phẩm, rồi đến chiến dịch toàn shop).
 * 3. Nếu tìm thấy chiến dịch, tính giá sale = gia - discount.
 * 4. Nếu không có chiến dịch nào, gia_khuyen_mai = null.
 */
export function applyActiveSaleToProduct(product, activeCampaigns, exact = false) {
  if (!product) return product;

  // Nếu sản phẩm đã có gia_khuyen_mai hợp lệ (nhỏ hơn giá gốc) được set riêng
  const originalPrice = exact ? readCents(product.gia) : Number(product.gia);
  if (hasProductPromotion(product, exact)) {
    return {
      ...product,
      gia_khuyen_mai: exact ? product.gia_khuyen_mai : Number(product.gia_khuyen_mai),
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

  if (exact) {
    const sale = exactSalePrice(originalPrice, matchedCampaign);
    return {
      ...product,
      gia_khuyen_mai: sale === null ? null : formatCents(sale),
      sale_campaign: sale === null ? null : saleCampaignDetails(matchedCampaign, matchedCampaign.gia_tri_giam),
    };
  }

  let discount = 0;
  const discountVal = Number(matchedCampaign.gia_tri_giam);

  const maxDiscount =
    matchedCampaign.giam_toi_da == null
      ? Infinity
      : Number(matchedCampaign.giam_toi_da);

  if (
    !Number.isFinite(originalPrice) ||
    originalPrice <= 0 ||
    !Number.isFinite(discountVal) ||
    discountVal <= 0 ||
    Number.isNaN(maxDiscount) ||
    maxDiscount < 0 ||
    !["PERCENT", "FIXED"].includes(matchedCampaign.loai_giam) ||
    (matchedCampaign.loai_giam === "PERCENT" && discountVal > 100)
  ) {
    return {
      ...product,
      gia_khuyen_mai: null,
      sale_campaign: null,
    };
  }

  if (matchedCampaign.loai_giam === "PERCENT") {
    discount = Math.min(Math.round((originalPrice * discountVal) / 100), maxDiscount);
  } else {
    discount = Math.round(discountVal);
  }

  const salePrice = Math.round(Math.max(0, originalPrice - discount) * 100) / 100;

  return {
    ...product,
    gia_khuyen_mai: salePrice < originalPrice ? salePrice : null,
    sale_campaign: salePrice < originalPrice ? saleCampaignDetails(matchedCampaign, discountVal) : null,
  };
}

function saleCampaignDetails(campaign, discountValue) {
  return {
    ma_voucher: campaign.ma_voucher,
    ma_code: campaign.ma_code,
    ten_voucher: campaign.ten_voucher,
    loai_giam: campaign.loai_giam,
    gia_tri_giam: discountValue,
  };
}

function exactSalePrice(price, campaign) {
  const value = readCents(campaign.gia_tri_giam);
  const max = readCents(campaign.giam_toi_da);
  if (price === null || price <= 0n || value === null || value <= 0n || (campaign.giam_toi_da != null && max === null)) return null;
  let discount;
  if (campaign.loai_giam === "PERCENT" && value <= 10_000n) {
    discount = roundDiscountCents(price, value);
    if (max !== null && discount > max) discount = max;
  } else if (campaign.loai_giam === "FIXED") {
    discount = roundDiscountCents(value);
  } else return null;
  if (discount === 0n) return null;
  return discount > price ? 0n : price - discount;
}

/**
 * Áp dụng tính giá Sale cho một mảng sản phẩm
 */
export function applyActiveSaleToProducts(products, activeCampaigns) {
  return products.map((p) => applyActiveSaleToProduct(p, activeCampaigns));
}

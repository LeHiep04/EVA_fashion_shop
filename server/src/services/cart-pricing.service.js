import db from "../config/database.js";
import { compareUnsignedIds, readOrderId } from "../utils/order-id.js";
import { formatCents, MAX_ORDER_CENTS, readCents, roundDiscountCents } from "../utils/banking-money.js";
import { freeShippingProgress } from "../config/shipping-policy.js";

import {
  getActiveSaleCampaigns,
  applyActiveSaleToProduct,
  groupFlashSaleQuantities,
  hasProductPromotion,
  lockVoucherRows,
} from "./product-sale.service.js";

export const createPricingError = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

export function createFlashSaleConflict(pricing) {
  const error = createPricingError(
    "Flash Sale đã thay đổi, hết hạn hoặc không còn đủ lượt. Vui lòng kiểm tra và xác nhận lại báo giá.",
    409
  );
  if (pricing) error.pricing = pricing;
  else error.refreshPricing = true;
  return error;
}

export const readCartInteger = (value) => {
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return typeof value === "number" ? value : NaN;
};

export function normalizeCartItems(items, exact = false) {
  if (!Array.isArray(items) || items.length === 0) {
    throw createPricingError("Giỏ hàng đang trống.");
  }

  if (items.length > 50) {
    throw createPricingError("Giỏ hàng có quá nhiều sản phẩm.");
  }

  const normalizedItems = new Map();

  for (const item of items) {
    const variantId = exact ? readOrderId(item?.ma_bien_the) : readCartInteger(item?.ma_bien_the);
    const quantity = readCartInteger(item?.so_luong);

    if (
      (exact ? variantId === null : !Number.isSafeInteger(variantId) || variantId <= 0) ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    ) {
      throw createPricingError(
        "Thông tin sản phẩm trong giỏ hàng không hợp lệ."
      );
    }

    normalizedItems.set(
      variantId,
      (normalizedItems.get(variantId) || 0) + quantity
    );
  }

  for (const quantity of normalizedItems.values()) {
    if (!Number.isSafeInteger(quantity) || quantity > 999) {
      throw createPricingError(
        "Số lượng sản phẩm không hợp lệ."
      );
    }
  }

  return new Map(
    [...normalizedItems.entries()].sort((a, b) => exact ? compareUnsignedIds(a[0], b[0]) : a[0] - b[0])
  );
}

export async function calculateCartPricing(
  items,
  {
    connection = db,
    lockRows = false,
    voucherId = null,
    exact = false,
  } = {}
) {
  const normalizedItems = items instanceof Map ? items : normalizeCartItems(items, exact);
  const cartVariants = [];

  for (const [variantId, quantity] of normalizedItems) {
    const [variants] = await connection.query(
      `SELECT
         ${exact ? "CAST(bt.ma_bien_the AS CHAR) AS ma_bien_the" : "bt.ma_bien_the"},
         bt.sku,
         bt.so_luong_ton,
         bt.gia_rieng,
         ${exact ? "CAST(sp.ma_sp AS CHAR) AS ma_sp" : "sp.ma_sp"},
         sp.ma_dm,
         sp.ten_sp,
         sp.gia,
         sp.gia_khuyen_mai,
         sp.trang_thai
       FROM bien_the_san_pham bt
       INNER JOIN san_pham sp
         ON bt.ma_sp = sp.ma_sp
       WHERE bt.ma_bien_the = CAST(? AS UNSIGNED)
         AND bt.trang_thai = 1
       ${lockRows ? "FOR UPDATE" : ""}`,
      [variantId]
    );

    if (
      !variants.length ||
      variants[0].trang_thai === "HIDDEN"
    ) {
      throw createPricingError(
        `Sản phẩm có mã biến thể ${variantId} không còn kinh doanh.`
      );
    }

    const variant = variants[0];

    if (Number(variant.so_luong_ton) < quantity) {
      throw createPricingError(
        `Sản phẩm ${variant.ten_sp} không đủ tồn kho. Hiện còn ${variant.so_luong_ton} sản phẩm.`
      );
    }

    cartVariants.push({ variant, quantity });
  }

  const eligibleCategories = new Set(cartVariants
    .filter(({ variant }) => variant.gia_rieng == null && !hasProductPromotion(variant, exact))
    .map(({ variant }) => Number(variant.ma_dm)));
  const relevantCampaigns = (campaigns) => campaigns.filter((campaign) =>
    campaign.pham_vi_ap_dung === "ALL" || eligibleCategories.has(Number(campaign.ma_dm_ap_dung))
  );
  const readCampaigns = async () => eligibleCategories.size
    ? relevantCampaigns(await getActiveSaleCampaigns(connection, exact))
    : [];
  let campaigns = await readCampaigns();
  const lockedIds = new Set();
  if (lockRows) {
    for (const campaign of campaigns) lockedIds.add(campaign.ma_voucher);
    if (voucherId != null) lockedIds.add(voucherId);
    await lockVoucherRows(connection, lockedIds, exact);
    // Sau khi chờ khóa, đọc lại thời gian, trạng thái, giá và lượt dùng đã commit.
    campaigns = await readCampaigns();
  }

  const flashSaleShortages = [];
  let orderItems;
  while (true) {
    orderItems = cartVariants.map(({ variant, quantity }) => priceCartLine(variant, quantity, campaigns, exact));
    const quantities = groupFlashSaleQuantities(orderItems);
    const unavailable = new Set();

    for (const campaign of campaigns) {
      const requested = quantities.get(campaign.ma_voucher) ?? 0;
      const available = Number(campaign.so_luong) - Number(campaign.da_su_dung);
      if (requested > available) {
        unavailable.add(campaign.ma_voucher);
        flashSaleShortages.push({
          ma_flash_sale: campaign.ma_voucher,
          ten_voucher: campaign.ten_voucher,
          so_luong_yeu_cau: requested,
          luot_con_lai: available,
        });
      }
    }

    if (!unavailable.size) {
      if (lockRows && [...quantities.keys()].some((id) => !lockedIds.has(id))) {
        throw createFlashSaleConflict();
      }
      break;
    }
    // Báo giá lại cả nhóm bị thiếu lượt, theo cùng thứ tự ưu tiên chiến dịch.
    campaigns = campaigns.filter(({ ma_voucher }) => !unavailable.has(ma_voucher));
  }

  const sum = orderItems.reduce((total, item) => total + item.thanh_tien, exact ? 0n : 0);
  const tam_tinh = exact ? sum : Math.round(sum * 100) / 100;

  if (
    exact ? tam_tinh < 0n || tam_tinh > MAX_ORDER_CENTS
      : !Number.isFinite(tam_tinh) || tam_tinh < 0 || tam_tinh > 9999999999999.99
  ) {
    throw createPricingError(
      "Tổng giá trị giỏ hàng không hợp lệ."
    );
  }

  return {
    orderItems,
    tam_tinh,
    flashSaleShortages,
  };
}

function priceCartLine(variant, quantity, campaigns, exact) {
  const pricedProduct = variant.gia_rieng == null ? applyActiveSaleToProduct(variant, campaigns, exact) : null;
  const saleCampaign = pricedProduct?.sale_campaign ?? null;
  const sourcePrice = variant.gia_rieng ?? pricedProduct?.gia_khuyen_mai ?? variant.gia;
  const price = exact ? readCents(sourcePrice) : Number(sourcePrice);
  if (exact ? price === null : !Number.isFinite(price) || price < 0) throw createPricingError("Giá sản phẩm không hợp lệ.");

  return {
    ma_bien_the: variant.ma_bien_the,
    ma_sp: variant.ma_sp,
    ma_dm: variant.ma_dm,
    ten_san_pham: variant.ten_sp,
    sku: variant.sku,
    don_gia: price,
    so_luong: quantity,
    thanh_tien: exact ? price * BigInt(quantity) : Math.round(price * quantity * 100) / 100,
    ma_flash_sale: saleCampaign?.ma_voucher ?? null,
    sale_campaign: saleCampaign,
  };
}

export async function getVoucherForPricing(connection, { id, code, exact = false }) {
  const [rows] = await connection.query(
    `SELECT v.*, ${exact ? "CAST(v.ma_voucher AS CHAR) AS ma_voucher," : ""}
      (SELECT dm.ten_dm FROM danh_muc dm WHERE dm.ma_dm = v.ma_dm_ap_dung) AS ten_dm,
      UNIX_TIMESTAMP(v.ngay_bat_dau) * 1000 AS starts_at,
      UNIX_TIMESTAMP(v.ngay_ket_thuc) * 1000 AS ends_at,
      UNIX_TIMESTAMP(NOW(3)) * 1000 AS server_time
     FROM voucher v
     WHERE ${id == null ? "v.ma_code = ?" : "v.ma_voucher = CAST(? AS UNSIGNED)"}
     LIMIT 1`,
    [id ?? code]
  );
  if (!rows.length) throw createPricingError("Mã giảm giá không tồn tại.", 404);
  const [voucher] = rows;
  if (Number(voucher.is_flash_sale) === 1) {
    throw createPricingError("Flash Sale được áp dụng tự động vào giá sản phẩm.");
  }
  return voucher;
}

export function calculateVoucherDiscount(
  voucher,
  orderItems,
  tam_tinh,
  exact = false,
) {
  if (!voucher) {
    throw createPricingError(
      "Mã giảm giá không tồn tại.",
      404
    );
  }

  if (Number(voucher.is_flash_sale) === 1) {
    throw createPricingError(
      "Flash Sale đã được áp dụng tự động vào giá sản phẩm."
    );
  }

  if (Number(voucher.trang_thai) !== 1) {
    throw createPricingError(
      "Mã giảm giá đã ngừng hoạt động."
    );
  }

  const now = Number(voucher.server_time ?? Date.now());
  const start = voucher.starts_at === null ? NaN : Number(voucher.starts_at ?? Date.parse(voucher.ngay_bat_dau));
  const end = voucher.ends_at === null ? NaN : Number(voucher.ends_at ?? Date.parse(voucher.ngay_ket_thuc));

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start
  ) {
    throw createPricingError(
      "Thời gian áp dụng voucher không hợp lệ."
    );
  }

  if (now < start) {
    throw createPricingError(
      "Mã giảm giá chưa đến thời gian sử dụng."
    );
  }

  if (now >= end) {
    throw createPricingError(
      "Mã giảm giá đã hết hạn."
    );
  }

  if (
    Number(voucher.da_su_dung) >=
    Number(voucher.so_luong)
  ) {
    throw createPricingError(
      "Mã giảm giá đã hết lượt sử dụng."
    );
  }

  const readMoney = exact ? readCents : Number;
  const validMoney = exact ? value => value !== null : Number.isFinite;
  const minOrder = readMoney(voucher.don_toi_thieu ?? "0");

  if (!validMoney(minOrder) || minOrder < 0) {
    throw createPricingError(
      "Điều kiện voucher không hợp lệ."
    );
  }

  if (tam_tinh < minOrder) {
    throw createPricingError(
      `Đơn hàng tối thiểu ${exact ? formatCents(minOrder) : minOrder.toLocaleString("vi-VN")}đ để sử dụng mã này.`
    );
  }

  let eligibleSubtotal = tam_tinh;

  if (voucher.pham_vi_ap_dung === "CATEGORY") {
    const categoryId = Number(voucher.ma_dm_ap_dung);

    if (!Number.isSafeInteger(categoryId) || categoryId <= 0) {
      throw createPricingError(
        "Danh mục áp dụng voucher không hợp lệ."
      );
    }

    eligibleSubtotal = orderItems
      .filter(
        (item) => Number(item.ma_dm) === categoryId
      )
      .reduce(
        (sum, item) => sum + item.thanh_tien,
        exact ? 0n : 0
      );
  } else if (voucher.pham_vi_ap_dung !== "ALL") {
    throw createPricingError(
      "Phạm vi áp dụng voucher không hợp lệ."
    );
  }

  if (eligibleSubtotal <= 0) {
    throw createPricingError(
      "Giỏ hàng không có sản phẩm phù hợp với mã giảm giá."
    );
  }

  const discountValue = readMoney(voucher.gia_tri_giam);

  if (
    !validMoney(discountValue) ||
    discountValue <= 0
  ) {
    throw createPricingError(
      "Giá trị giảm không hợp lệ."
    );
  }

  let discount;

  if (voucher.loai_giam === "PERCENT") {
    if (discountValue > (exact ? 10_000n : 100)) {
      throw createPricingError(
        "Phần trăm giảm không hợp lệ."
      );
    }

    discount = exact ? roundDiscountCents(eligibleSubtotal, discountValue) : (eligibleSubtotal * discountValue) / 100;
  } else if (voucher.loai_giam === "FIXED") {
    discount = exact ? roundDiscountCents(discountValue) : discountValue;
  } else {
    throw createPricingError(
      "Loại giảm giá không hợp lệ."
    );
  }

  let maxDiscount = exact ? tam_tinh : Infinity;
  if (voucher.giam_toi_da != null) {
    maxDiscount = readMoney(voucher.giam_toi_da);

    if (
      !validMoney(maxDiscount) ||
      maxDiscount < 0
    ) {
      throw createPricingError(
        "Mức giảm tối đa không hợp lệ."
      );
    }

  }

  const tien_giam = exact
    ? [eligibleSubtotal, tam_tinh, maxDiscount].reduce((min, value) => value < min ? value : min, discount)
    : Math.min(eligibleSubtotal, tam_tinh, maxDiscount, Math.max(0, Math.round(discount)));

  return {
    ma_voucher: voucher.ma_voucher,
    ma_code: voucher.ma_code,
    ten_voucher: voucher.ten_voucher,
    loai_giam: voucher.loai_giam,
    gia_tri_giam: discountValue,
    pham_vi_ap_dung: voucher.pham_vi_ap_dung,
    ma_dm_ap_dung: voucher.ma_dm_ap_dung,
    ten_dm: voucher.ten_dm,
    eligibleSubtotal,
    tien_giam,
  };
}

export async function calculateOrderPricing(normalizedItems, {
  connection = db, lockRows = false, voucher, voucherId, exact = false,
} = {}) {
  const { orderItems, tam_tinh, flashSaleShortages } =
    await calculateCartPricing(normalizedItems, { connection, lockRows, voucherId, exact });
  const selectedVoucher = voucherId == null
    ? voucher
    : await getVoucherForPricing(connection, { id: voucherId, exact });
  const applied = selectedVoucher ? calculateVoucherDiscount(selectedVoucher, orderItems, tam_tinh, exact) : null;
  const zero = exact ? 0n : 0;
  const tien_giam = applied?.tien_giam ?? zero;
  const money = exact ? formatCents : value => value;
  const netCents = exact ? tam_tinh - tien_giam : Math.round((tam_tinh - tien_giam) * 100);

  return {
    ma_voucher: applied?.ma_voucher ?? null,
    voucher: exact && applied ? {
      ...applied, gia_tri_giam: money(applied.gia_tri_giam), eligibleSubtotal: money(applied.eligibleSubtotal), tien_giam: money(tien_giam),
    } : applied,
    tam_tinh: money(tam_tinh),
    tien_giam: money(tien_giam),
    phi_van_chuyen: money(zero),
    tong_tien: exact ? formatCents(netCents) : netCents / 100,
    free_shipping: freeShippingProgress(netCents),
    chi_tiet: exact ? orderItems.map(item => ({ ...item, don_gia: money(item.don_gia), thanh_tien: money(item.thanh_tien) })) : orderItems,
    flash_sale_shortages: flashSaleShortages,
  };
}

export function matchesOrderPricing(expected, pricing) {
  if (!Array.isArray(expected?.chi_tiet) || expected.chi_tiet.length !== pricing.chi_tiet.length) {
    return false;
  }
  const expectedById = new Map(expected.chi_tiet.map((item) => [item?.ma_bien_the, item]));
  return expected.tam_tinh === pricing.tam_tinh
    && expected.tien_giam === pricing.tien_giam
    && expected.phi_van_chuyen === pricing.phi_van_chuyen
    && expected.tong_tien === pricing.tong_tien
    && pricing.chi_tiet.every((item) => {
      const previous = expectedById.get(item.ma_bien_the);
      return previous?.so_luong === item.so_luong && previous.don_gia === item.don_gia
        && (previous.ma_flash_sale ?? null) === item.ma_flash_sale;
    });
}

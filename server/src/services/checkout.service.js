import db from "../config/database.js";
import { requireSepayCheckout } from "../config/sepay.js";
import {
  normalizeCartItems,
  calculateOrderPricing,
  createFlashSaleConflict,
  matchesOrderPricing,
  readCartInteger,
} from "./cart-pricing.service.js";
import { groupFlashSaleQuantities } from "./product-sale.service.js";
import {
  canRequireStandardizedAddress,
  hasShippingAddressSchema,
  isStandardizedAddress,
  lockCustomerForAddressWrites,
  getCustomerId,
} from "./address.service.js";
import { ShippingAddressError } from "../utils/shipping-address-error.js";
import { readGhnShippingConfig } from "./ghn-shipping.service.js";
import { calculateShippingParcel, readShippingParcelConfig } from "./shipping-parcel.service.js";
import { consumeShippingQuote, getQuoteAddress, hasShippingOrderSchema, lockShippingQuote, pricingWithShipping, shippingSnapshot } from "./shipping-quote.service.js";
import { bankingAddressAndVoucher, checkoutMethod, readBankingInput } from "../utils/banking-checkout.js";
import { readOrderId, serializeOrderId } from "../utils/order-id.js";
import { createPaymentRequest, findBankingCheckout, hasPaymentRequestSchema, requirePaymentRequestSchema } from "./payment-request.service.js";
import {
  checkoutFingerprint, findCheckoutIntent, idempotencyConflict, readCheckoutKey,
  replayCheckoutIntent, saveCheckoutIntent, scopedPaymentKey,
} from "./checkout-intent.service.js";

const createError = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

function hasFlashSaleConflict(expected, pricing) {
  if (pricing.flash_sale_shortages.length) return true;
  if (!Array.isArray(expected?.chi_tiet)) return false;
  const currentByVariant = new Map(pricing.chi_tiet.map(item => [item.ma_bien_the, item]));
  return expected.chi_tiet.some(item => item?.ma_flash_sale != null
    && currentByVariant.get(item.ma_bien_the)?.ma_flash_sale !== item.ma_flash_sale);
}

function requireNewShippingQuote(error, pricing) {
  error.code = "SHIPPING_QUOTE_CHANGED";
  error.shippingQuoteRequired = true;
  if (pricing) error.pricing = { ...pricing, phi_van_chuyen: null, tong_tien: null };
  return error;
}

const shippingCheckoutEnabled = () => process.env.GHN_SHIPPING_CHECKOUT_ENABLED === "true";

export async function getShippingCheckoutCapabilities(addressSchemaReady) {
  const enabled = shippingCheckoutEnabled();
  let ready = false;
  if (enabled && addressSchemaReady) {
    try {
      readGhnShippingConfig();
      readShippingParcelConfig();
      ready = await hasShippingOrderSchema();
    } catch (error) {
      if (!(error instanceof ShippingAddressError)) throw error;
    }
  }
  return { shipping_checkout_enabled: enabled, shipping_checkout_ready: ready };
}

async function replayOrder(connection, row, account, customer, key, fingerprint) {
  const stored = replayCheckoutIntent(row, fingerprint);
  if (!stored?.payment) return stored;
  const input = { key: scopedPaymentKey(account, key), fingerprint: row.fingerprint };
  const current = await findBankingCheckout(connection, customer, input);
  if (!current || current.payment.request_id !== stored.payment.request_id) throw new Error("Checkout payment receipt mismatch");
  return { ...current, replayed: true };
}

export const createCheckoutOrder = async (ma_tk, data, idempotencyKey) => {
  const method = checkoutMethod(data?.phuong_thuc);
  const exact = method === "BANKING";
  const accountId = readOrderId(ma_tk);
  const key = readCheckoutKey(idempotencyKey);
  const { ma_dia_chi, ghi_chu, items, ma_voucher, quote_id } = data ?? {};
  const { addressId, voucherId } = exact ? bankingAddressAndVoucher(data) : {
    addressId: readCartInteger(ma_dia_chi), voucherId: ma_voucher == null ? null : readCartInteger(ma_voucher),
  };

  if (!exact && (!Number.isSafeInteger(addressId) || addressId <= 0)) {
    throw createError("Vui lòng chọn địa chỉ nhận hàng.");
  }

  if (ghi_chu != null && (typeof ghi_chu !== "string" || ghi_chu.length > 500)) {
    throw createError("Ghi chú không hợp lệ.");
  }

  if (!exact && voucherId != null && (!Number.isSafeInteger(voucherId) || voucherId <= 0)) {
    throw createError("Mã voucher không hợp lệ.");
  }

  const quoteId = quote_id == null || quote_id === "" ? null : quote_id;
  if (quoteId !== null && (typeof quoteId !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(quoteId))) {
    throw new ShippingAddressError(409, "SHIPPING_QUOTE_INVALID", "Báo giá vận chuyển không hợp lệ.");
  }
  const normalizedItems = normalizeCartItems(items, exact);
  const fingerprint = checkoutFingerprint({ method, addressId, voucherId, normalizedItems, quoteId, note: ghi_chu?.trim() || null });
  const ma_kh = await getCustomerId(accountId, true);
  const replay = await replayOrder(db, await findCheckoutIntent(db, ma_kh, key), accountId, ma_kh, key, fingerprint);
  if (replay) return replay;

  // Resolve schema and config without using an extra pooled connection inside the checkout transaction.
  const paymentSchemaReady = await hasPaymentRequestSchema();
  const shippingEnabled = shippingCheckoutEnabled();
  let requireStandardized = false, parcelConfig, profile, banking, validationError;
  try {
    if (exact) {
      banking = readBankingInput(accountId, data, idempotencyKey);
      if (!paymentSchemaReady) await requirePaymentRequestSchema();
      profile = requireSepayCheckout();
    }
    if (shippingEnabled) {
      if (!await hasShippingAddressSchema() || !await hasShippingOrderSchema()) {
        throw new ShippingAddressError(503, "SHIPPING_CHECKOUT_SCHEMA_NOT_READY", "Hệ thống chưa hỗ trợ lưu thông tin vận chuyển.");
      }
      readGhnShippingConfig();
      parcelConfig = readShippingParcelConfig();
      if (!quoteId) throw new ShippingAddressError(409, "SHIPPING_QUOTE_REQUIRED", "Vui lòng lấy báo giá vận chuyển trước khi đặt hàng.");
    } else {
      if (quoteId) throw new ShippingAddressError(409, "SHIPPING_QUOTE_CHANGED", "Thông tin vận chuyển đã thay đổi. Vui lòng kiểm tra lại.");
      requireStandardized = canRequireStandardizedAddress() && await hasShippingAddressSchema();
    }
  } catch (error) { validationError = error; }
  const expected = exact ? banking?.pricing : data?.expected_pricing;

  const addressProjection = requireStandardized ? "ma_dia_chi, ghn_address_version" : "ma_dia_chi";
  const connection = await db.getConnection();
  let commitStarted = false, discardConnection = false;

  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();

    await lockCustomerForAddressWrites(connection, ma_kh);
    const stored = await replayOrder(connection, await findCheckoutIntent(connection, ma_kh, key), accountId, ma_kh, key, fingerprint);
    const legacy = !stored && paymentSchemaReady && (!exact || banking)
      ? await findBankingCheckout(connection, ma_kh, banking ?? { key }) : null;
    if (legacy && !exact) throw idempotencyConflict();
    if (stored || legacy) {
      await connection.rollback();
      return stored || legacy;
    }
    if (validationError) throw validationError;

    let address, quoteRecord, snapshot;
    if (shippingEnabled) {
      address = await getQuoteAddress(ma_kh, addressId, connection, { lockRows: true, exact });
      quoteRecord = await lockShippingQuote(connection, quoteId, ma_kh, method);
    } else {
      const [[selected]] = await connection.query(
        `SELECT ${addressProjection} FROM dia_chi WHERE ma_dia_chi = ? AND ma_kh = ? FOR UPDATE`,
        [addressId, ma_kh],
      );
      if (!selected) throw createError("Địa chỉ nhận hàng không hợp lệ.", 400);
      if (requireStandardized && !isStandardizedAddress(selected)) {
        throw new ShippingAddressError(
          422, "ADDRESS_UPDATE_REQUIRED", "Vui lòng cập nhật địa chỉ nhận hàng trước khi đặt hàng.",
        );
      }
    }

    let pricing = await calculateOrderPricing(normalizedItems, { connection, lockRows: true, voucherId, exact });
    if (shippingEnabled) {
      const parcel = calculateShippingParcel(normalizedItems, pricing.tam_tinh, parcelConfig);
      try {
        snapshot = shippingSnapshot(quoteRecord, { address, normalizedItems, pricing, parcel, method });
      } catch (error) {
        if (error.code !== "SHIPPING_QUOTE_CHANGED") throw error;
        const conflict = hasFlashSaleConflict(expected, pricing) ? createFlashSaleConflict(pricing) : error;
        throw requireNewShippingQuote(conflict, pricing);
      }
      pricing = pricingWithShipping(pricing, snapshot.fee, exact).pricing;
    }
    if (!matchesOrderPricing(expected, pricing)) {
      if (hasFlashSaleConflict(expected, pricing)) throw createFlashSaleConflict(pricing);
      const error = createError("Giá đơn hàng đã thay đổi. Vui lòng kiểm tra và xác nhận lại.", 409);
      error.pricing = pricing;
      throw error;
    }

    const { ma_voucher: appliedVoucherId, tam_tinh, tien_giam, phi_van_chuyen, tong_tien, chi_tiet } = pricing;

    for (const [campaignId, quantity] of groupFlashSaleQuantities(chi_tiet)) {
      const [result] = await connection.query(
        `UPDATE voucher
         SET da_su_dung = da_su_dung + ?
         WHERE ma_voucher = CAST(? AS UNSIGNED) AND is_flash_sale = 1 AND trang_thai = 1
           AND da_su_dung + ? <= so_luong
           AND ngay_bat_dau <= NOW() AND ngay_ket_thuc > NOW()`,
        [quantity, campaignId, quantity]
      );
      if (result.affectedRows !== 1) throw createFlashSaleConflict();
    }

    if (appliedVoucherId != null) {
      const [voucherResult] = await connection.query(
        `UPDATE voucher
        SET da_su_dung = da_su_dung + 1
        WHERE ma_voucher = CAST(? AS UNSIGNED)
          AND trang_thai = 1
          AND is_flash_sale = 0
          AND da_su_dung < so_luong
          AND ngay_bat_dau <= NOW()
          AND ngay_ket_thuc > NOW()`,
        [appliedVoucherId]
      );

      if (voucherResult.affectedRows !== 1) {
        throw createError(
          "Voucher không còn khả dụng. Vui lòng thử lại.",
          409
        );
      }
    }

    const shippingSnapshotValues = snapshot ? [
      JSON.stringify(address), JSON.stringify(snapshot),
      snapshot.estimated_delivery_at?.slice(0, 19).replace("T", " ") ?? null,
    ] : [];
    await connection.execute(
      `INSERT INTO don_hang
      (ma_kh, ma_dia_chi, ma_voucher, tam_tinh,
        tien_giam, phi_van_chuyen, tong_tien,
        trang_thai, ghi_chu, da_ghi_nhan_kho_va_luot${snapshot ? ", shipping_address_snapshot, shipping_quote_snapshot, estimated_delivery_at" : ""})
      VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, 1${snapshot ? ", ?, ?, ?" : ""})`,
      [
        ma_kh,
        addressId,
        appliedVoucherId,
        tam_tinh,
        tien_giam,
        phi_van_chuyen,
        tong_tien,
        ghi_chu?.trim() || null,
        ...shippingSnapshotValues,
      ]
    );

    // mysql2's insertId may be rounded by the legacy pool configuration.
    const [[{ id: ma_dh }]] = await connection.query("SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id");

    for (const item of chi_tiet) {
      await connection.query(
        `INSERT INTO chi_tiet_don_hang
         (ma_dh, ma_bien_the, ten_san_pham, sku,
          don_gia, so_luong, thanh_tien, ma_flash_sale)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          ma_dh,
          item.ma_bien_the,
          item.ten_san_pham,
          item.sku,
          item.don_gia,
          item.so_luong,
          item.thanh_tien,
          item.ma_flash_sale,
        ]
      );

      const [stockResult] = await connection.query(
        `UPDATE bien_the_san_pham
         SET so_luong_ton = so_luong_ton - ?
         WHERE ma_bien_the = CAST(? AS UNSIGNED)
           AND trang_thai = 1
           AND so_luong_ton >= ?`,
        [item.so_luong, item.ma_bien_the, item.so_luong]
      );

      if (stockResult.affectedRows !== 1) {
        throw createError("Tồn kho đã thay đổi. Vui lòng thử đặt hàng lại.", 409);
      }
    }

    await connection.query(
      `INSERT INTO thanh_toan
       (ma_dh, phuong_thuc, so_tien, trang_thai)
       VALUES (?, ?, ?, 'PENDING')`,
      [ma_dh, method, tong_tien]
    );

    let bankingResponse;
    if (exact) {
      const input = { key: scopedPaymentKey(accountId, key), fingerprint };
      await createPaymentRequest(connection, { orderId: ma_dh, profile, input });
      bankingResponse = await findBankingCheckout(connection, ma_kh, input, false);
      if (!bankingResponse) throw new Error("Missing stored payment request before checkout commit");
    }
    const response = bankingResponse ?? {
      ma_dh: serializeOrderId(ma_dh),
      ...pricing,
      trang_thai: "PENDING",
      phuong_thuc: "COD",
      ...(snapshot && { shipping_quote_id: snapshot.quote_id, estimated_delivery_at: snapshot.estimated_delivery_at }),
    };
    await saveCheckoutIntent(connection, ma_kh, key, fingerprint, response);
    if (quoteRecord) await consumeShippingQuote(connection, quoteRecord);
    commitStarted = true;
    await connection.commit();
    return response;
  } catch (error) {
    if (commitStarted) {
      discardConnection = true;
      connection.destroy();
      const stored = await findCheckoutIntent(db, ma_kh, key).catch(() => null);
      if (stored?.fingerprint) return replayOrder(db, stored, accountId, ma_kh, key, fingerprint);
      throw new ShippingAddressError(503, "CHECKOUT_COMMIT_UNKNOWN", "Chưa xác định được kết quả đặt hàng. Vui lòng kiểm tra lại bằng cùng mã yêu cầu.");
    }
    try {
      await connection.rollback();
    } catch (rollbackError) {
      discardConnection = true;
      connection.destroy();
      throw new ShippingAddressError(503, "CHECKOUT_ROLLBACK_UNKNOWN", "Chưa xác định được trạng thái giao dịch. Vui lòng kiểm tra lịch sử đơn hàng.");
    }
    if (error.refreshPricing) {
      try {
        error.pricing = await calculateOrderPricing(normalizedItems, { connection, voucherId, exact });
      } catch (quoteError) {
        if (quoteError.status == null || quoteError.status >= 500) throw quoteError;
        // Nếu giỏ hoặc voucher cũng đã đổi, giao diện tải lại và hiển thị lỗi tương ứng.
      }
    }
    if (["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(error.code)) {
      throw createError("Giá hoặc tồn kho đang được cập nhật. Vui lòng thử đặt hàng lại.", 409);
    }
    if (shippingEnabled && error.refreshPricing) throw requireNewShippingQuote(error, error.pricing);
    if (shippingEnabled && !error.status) {
      throw new ShippingAddressError(500, "SHIPPING_CHECKOUT_FAILED", "Không thể ghi nhận đơn hàng. Vui lòng thử lại.");
    }
    throw error;
  } finally {
    if (!discardConnection) connection.release();
  }
};

export async function resolveCheckoutIntent(account, idempotencyKey) {
  const key = readCheckoutKey(idempotencyKey);
  const customer = await getCustomerId(account, true);
  const paymentSchemaReady = await hasPaymentRequestSchema();
  const connection = await db.getConnection();
  let discard = false;
  try {
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();
    await lockCustomerForAddressWrites(connection, customer);
    const row = await findCheckoutIntent(connection, customer, key);
    const receipt = row ? (row.fingerprint ? await replayOrder(connection, row, readOrderId(account), customer, key) : null)
      : paymentSchemaReady ? await findBankingCheckout(connection, customer, { key }) : null;
    if (!row && !receipt) {
      const [[{ recent }]] = await connection.execute(`SELECT COUNT(*) AS recent FROM checkout_intent
        WHERE ma_kh = CAST(? AS UNSIGNED) AND created_at >= CURRENT_TIMESTAMP(3) - INTERVAL 1 HOUR AND ma_dh IS NULL`, [customer]);
      if (Number(recent) >= 30) throw new ShippingAddressError(429, "CHECKOUT_RECOVERY_LIMIT", "Bạn đã kiểm tra quá nhiều lượt đặt. Vui lòng thử lại sau.");
      // Closing the key under the same lock prevents a delayed POST from creating an order later.
      await connection.execute("INSERT INTO checkout_intent (ma_kh, intent_key) VALUES (CAST(? AS UNSIGNED), ?)", [customer, key]);
    }
    await connection.commit();
    return receipt;
  } catch (error) {
    try { await connection.rollback(); } catch { discard = true; connection.destroy(); }
    throw error;
  } finally {
    if (!discard) connection.release();
  }
}

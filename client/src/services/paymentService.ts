import api from "./api";
import type { BankingDraft, ExactPricing, PaymentSnapshot } from "../types/payment";
import type { ShippingQuoteRequest } from "./checkoutService";
import { checkoutIntentApi, checkoutIntentHeaders } from "./checkoutService";
import { hasShippingFees } from "../utils/shippingPolicy";

export const isPaymentId = (value: unknown): value is string => typeof value === "string"
  && /^[1-9][0-9]{0,19}$/.test(value) && BigInt(value) <= 18446744073709551615n;
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" ? value as Record<string, unknown> : {};
const decimal = (value: unknown): value is string => typeof value === "string" && /^\d{1,13}\.\d{2}$/.test(value);
const invalid = () => new Error("Dữ liệu thanh toán không hợp lệ.");

export async function getBankingQuote(input: ShippingQuoteRequest, signal: AbortSignal) {
  const { data } = await api.post<unknown>("/checkout/quote", { ...input, phuong_thuc: "BANKING" }, { signal });
  const result = object(object(data).data), q = object(result.shipping_quote), p = object(result.pricing_exact);
  const { threshold, remaining } = object(p.free_shipping);
  if (object(data).success !== true || q.provider !== "GHN" || typeof q.quote_id !== "string" || !/^[\w-]{43}$/.test(q.quote_id)
      || typeof q.expires_at !== "string" || !Number.isFinite(Date.parse(q.expires_at)) ||
      !decimal(p.tam_tinh) || !decimal(p.tien_giam) || !decimal(p.phi_van_chuyen) || !decimal(p.tong_tien)
      || !hasShippingFees(q) || p.phi_van_chuyen !== `${q.customer_fee}.00`
      || typeof threshold !== "number" || !Number.isSafeInteger(threshold) || threshold <= 0
      || typeof remaining !== "number" || !Number.isFinite(remaining) || remaining < 0 || remaining > threshold
      || !p.tong_tien.endsWith(".00") || !Array.isArray(p.chi_tiet) || p.chi_tiet.length === 0) throw invalid();
  const lines = p.chi_tiet.map((line: unknown) => {
    const { ma_bien_the, so_luong, don_gia, ma_flash_sale } = object(line);
    if (!isPaymentId(ma_bien_the) || typeof so_luong !== "number" || !Number.isSafeInteger(so_luong) || so_luong < 1
      || !decimal(don_gia) || (ma_flash_sale !== null && !isPaymentId(ma_flash_sale))) throw invalid();
    return { ma_bien_the, so_luong, don_gia, ma_flash_sale };
  });
  const pricing: ExactPricing = { tam_tinh: p.tam_tinh, tien_giam: p.tien_giam, phi_van_chuyen: p.phi_van_chuyen,
    tong_tien: p.tong_tien, chi_tiet: lines };
  return {
    id: q.quote_id, expiry: Date.parse(q.expires_at), pricing, freeShipping: { threshold, remaining },
    shippingFees: { fee: q.fee, customer_fee: q.customer_fee, merchant_subsidy: q.merchant_subsidy },
  };
}

export async function createBankingOrder(draft: BankingDraft, key: string, credential: string) {
  const { data } = await checkoutIntentApi.post<unknown>("/checkout", draft, { headers: checkoutIntentHeaders(key, credential) });
  const result = object(object(data).data), payment = object(result.payment);
  if (object(data).success !== true || !isPaymentId(result.ma_dh) || result.ma_dh !== payment.order_id
      || !isPaymentId(payment.request_id) || payment.method !== "BANKING" || result.tong_tien !== draft.expected_pricing.tong_tien) throw invalid();
  return { orderId: result.ma_dh, requestId: payment.request_id };
}

const states = ["PAYABLE", "PAYMENT_UNAVAILABLE", "EXPIRING", "EXPIRED", "CANCELLED", "UNDER_REVIEW", "PAID"];
const date = (value: unknown) => typeof value === "string" && /Z$/.test(value) ? Date.parse(value) : NaN;
export async function readPayment(orderId: string, signal: AbortSignal): Promise<PaymentSnapshot> {
  if (!isPaymentId(orderId)) throw invalid();
  const { data } = await api.get<unknown>(`/payment/orders/${orderId}/request`, { signal, timeout: 8000 });
  const row = object(object(data).data);
  const serverTime = date(row.server_time), expiresAt = date(row.expires_at);
  if (object(data).success !== true || row.order_id !== orderId || row.method !== "BANKING" || !isPaymentId(row.request_id)
    || typeof row.amount_vnd !== "string" || !/^[1-9]\d{0,12}$/.test(row.amount_vnd) || typeof row.display_status !== "string"
    || !states.includes(row.display_status) || !Number.isFinite(serverTime) || !Number.isFinite(expiresAt)
    || (row.display_status === "PAID" && (row.payment_status !== "PAID" || row.request_status !== "SETTLED"))) throw invalid();
  const snapshot = {
    orderId, requestId: row.request_id, amount: row.amount_vnd, state: row.display_status, serverTime, expiresAt,
    orderStatus: typeof row.order_status === "string" ? row.order_status : "",
    paymentStatus: typeof row.payment_status === "string" ? row.payment_status : "",
  };
  if (row.display_status !== "PAYABLE") return snapshot;
  if (row.payment_status !== "PENDING" || row.order_status !== "PENDING" || row.request_status !== "OPEN" || expiresAt <= serverTime) throw invalid();
  const i = object(row.instructions), qr = object(i.vietqr);
  if (typeof i.bank_display_name !== "string" || typeof i.beneficiary !== "string" || typeof qr.bank !== "string"
    || typeof qr.acc !== "string" || !/^[A-Z0-9]{4,32}$/.test(qr.acc) || typeof qr.des !== "string"
    || typeof i.transfer_code !== "string" || !/^EVA[0-9A-F]{20}$/.test(i.transfer_code)
    || !qr.des.split(" ").includes(i.transfer_code) || qr.des !== i.transfer_content || qr.acc !== i.account_number
    || qr.bank !== i.bank_code || qr.amount !== row.amount_vnd || i.amount_vnd !== row.amount_vnd) throw invalid();
  const live = i.environment === "LIVE" && i.qr_mode === "LIVE";
  if (!live && (i.environment !== "TEST" || !["TEST", "MOCK"].includes(String(i.qr_mode)))) throw invalid();
  let image: string | null = null;
  if (live) {
    const expected = new URL("https://vietqr.app/img");
    expected.search = new URLSearchParams({ acc: qr.acc, bank: qr.bank, amount: row.amount_vnd, des: qr.des }).toString();
    if (i.qr_image_url !== expected.href) throw invalid();
    image = expected.href;
  }
  return { ...snapshot, instructions: { bank: i.bank_display_name, beneficiary: i.beneficiary, account: qr.acc, content: qr.des, image, live } };
}

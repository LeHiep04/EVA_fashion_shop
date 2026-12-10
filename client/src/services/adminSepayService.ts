import api from "./api";
import { isPaymentId } from "./paymentService";
import type { SepayLedgerPage, SepayLedgerRow } from "../types/adminSepay";

const base = "/admin/payments/sepay";
export const vnd = (value: string) => BigInt(value.split(".")[0]).toLocaleString("vi-VN") + " ₫";
const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
const invalid = () => new Error("Dữ liệu đối soát không hợp lệ.");
const amount = (value: unknown) => typeof value === "string" && /^\d+(?:\.00)?$/.test(value);
const nullableText = (value: unknown) => value === null || typeof value === "string";

function readRow(value: unknown): SepayLedgerRow {
  const row = record(value);
  if (!isPaymentId(row.ledger_id) || (row.request_id !== null && !isPaymentId(row.request_id))
    || (row.candidate_order_id !== null && !isPaymentId(row.candidate_order_id))
    || !amount(row.amount_vnd) || (row.expected_amount_vnd !== null && !amount(row.expected_amount_vnd))
    || ![row.transfer_code, row.reference_mask, row.reason].every(nullableText)
    || !["APPLIED", "REVIEW", "IGNORED"].includes(String(row.outcome)) || !["WEBHOOK", "API_V2"].includes(String(row.source))
    || !["IN", "OUT"].includes(String(row.direction)) || ![0, 1].includes(Number(row.needs_review))
    || typeof row.received_at !== "string" || !Number.isFinite(Date.parse(row.received_at))
    || typeof row.transaction_at !== "string" || !Number.isFinite(Date.parse(row.transaction_at))) throw invalid();
  return { ...row, needs_review: Number(row.needs_review) } as unknown as SepayLedgerRow;
}

export async function fetchSepayLedger(review: boolean, params: Record<string, string>, signal: AbortSignal): Promise<SepayLedgerPage> {
  const { data } = await api.get<unknown>(base + (review ? "/review" : "/transactions"), { params, signal });
  const result = record(record(data).data);
  const summary = record(result.summary);
  if (record(data).success !== true || !Array.isArray(result.items)
    || !(result.next_cursor === null || typeof result.next_cursor === "string")
    || typeof summary.review_count !== "string" || !/^\d+$/.test(summary.review_count)
    || typeof summary.review_in_vnd !== "string" || !amount(summary.review_in_vnd)) throw invalid();
  return { items: result.items.map(readRow), next_cursor: result.next_cursor,
    summary: { review_count: summary.review_count, review_in_vnd: summary.review_in_vnd } };
}

export async function fetchSepayDetail(id: string, signal: AbortSignal) {
  if (!isPaymentId(id)) throw invalid();
  const { data } = await api.get<unknown>(base + "/transactions/" + id, { signal });
  const row = readRow(record(data).data);
  if (record(data).success !== true || row.ledger_id !== id) throw invalid();
  return row;
}

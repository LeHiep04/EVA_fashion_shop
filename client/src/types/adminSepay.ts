export interface SepayLedgerRow {
  ledger_id: string;
  candidate_order_id: string | null;
  request_id: string | null;
  transfer_code: string | null;
  reference_mask: string | null;
  expected_amount_vnd: string | null;
  amount_vnd: string;
  source: "WEBHOOK" | "API_V2";
  direction: "IN" | "OUT";
  outcome: "APPLIED" | "REVIEW" | "IGNORED";
  reason: string | null;
  needs_review: number;
  received_at: string;
  transaction_at: string;
}

export interface SepayLedgerPage {
  items: SepayLedgerRow[];
  next_cursor: string | null;
  summary: { review_count: string; review_in_vnd: string };
}

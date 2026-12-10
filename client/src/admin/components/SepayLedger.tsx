import type { SepayLedgerRow } from "../../types/adminSepay";
import { vnd } from "../../services/adminSepayService";

const reasons: Record<string, string> = {
  AMOUNT_UNDER: "Thiếu tiền", AMOUNT_OVER: "Thừa tiền", PAYMENT_OUTSIDE_WINDOW: "Ngoài thời hạn thanh toán",
  PAYMENT_TIME_UNCERTAIN: "Chưa đủ bằng chứng về giờ giao dịch", CODE_MISSING: "Thiếu mã thanh toán",
  CODE_MEMO_MISMATCH: "Nội dung chuyển khoản không khớp", RECEIVER_MISMATCH: "Sai tài khoản nhận",
  RECEIVER_PROFILE_MISMATCH: "Phiên bản tài khoản nhận không khớp", ORDER_NOT_FOUND: "Không xác định được đơn",
  ALREADY_SETTLED: "Giao dịch bổ sung sau khi đã thanh toán", ORDER_CLOSED: "Đơn hoặc yêu cầu đã đóng",
  ORDER_INCONSISTENT: "Dữ liệu đơn cần xác minh", OUTBOUND: "Giao dịch tiền ra",
};
const outcomes = { APPLIED: "Đã áp dụng", REVIEW: "Cần đối soát", IGNORED: "Đã bỏ qua" };
const reason = (row: SepayLedgerRow) => row.reason ? (reasons[row.reason] ?? "Cần kiểm tra bằng chứng")
  : row.needs_review ? "Dữ liệu giữa các lần gửi không khớp" : "—";
const time = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

export function SepayLedgerTable({ rows, select }: { rows: SepayLedgerRow[]; select: (id: string) => void }) {
  return <div className="sepay-ledger-table"><table>
    <thead><tr><th>Giao dịch</th><th>Mã đơn</th><th>Tiền thực nhận</th><th>Thời điểm</th><th>Trạng thái</th><th>Nguyên nhân</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.ledger_id}>
      <td><button type="button" onClick={() => select(row.ledger_id)}>{row.transfer_code ?? "#" + row.ledger_id}</button></td>
      <td>{row.candidate_order_id ?? "—"}</td><td>{vnd(row.amount_vnd)}</td><td>{time(row.transaction_at)}</td>
      <td>{outcomes[row.outcome]}</td><td>{reason(row)}</td>
    </tr>)}</tbody>
  </table></div>;
}

export function SepayLedgerDetail({ row }: { row: SepayLedgerRow }) {
  return <dl className="sepay-ledger-detail">
    <dt>Mã giao dịch</dt><dd>{row.ledger_id}</dd>
    <dt>Tham chiếu</dt><dd>{row.reference_mask ?? "—"}</dd>
    <dt>Mã chuyển khoản</dt><dd>{row.transfer_code ?? "—"}</dd>
    <dt>Mã đơn</dt><dd>{row.candidate_order_id ?? "—"}</dd>
    <dt>Tiền yêu cầu</dt><dd>{row.expected_amount_vnd ? vnd(row.expected_amount_vnd) : "—"}</dd>
    <dt>Tiền giao dịch</dt><dd>{vnd(row.amount_vnd)}</dd>
    <dt>Thời điểm ngân hàng</dt><dd>{time(row.transaction_at)}</dd>
    <dt>Nguyên nhân</dt><dd>{reason(row)}</dd>
    <dt>Trạng thái</dt><dd>{outcomes[row.outcome]}</dd>
  </dl>;
}

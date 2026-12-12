import type { OrderDetail, OrderStatus } from "../../types/order";
import type { Shipment, ShipmentApiError, ShipmentProcessingStatus } from "../../types/shipment";

export const processingLabels: Record<ShipmentProcessingStatus, string> = {
  CREATING: "Đang tạo vận đơn",
  CREATED: "Đã tạo vận đơn",
  FAILED: "Tạo vận đơn thất bại",
  UNKNOWN: "Chưa xác định kết quả",
  CANCELLING: "Đang hủy vận đơn",
  CANCELLED: "Đã hủy vận đơn",
  CANCEL_UNKNOWN: "Chưa xác định kết quả hủy",
};

const ghnLabels = new Map(Object.entries({
  ready_to_pick: "Chờ lấy hàng", picking: "Đang lấy hàng", money_collect_picking: "Đang thu tiền lấy hàng",
  picked: "Đã lấy hàng", storing: "Đang lưu kho", sorting: "Đang phân loại", transporting: "Đang vận chuyển",
  delivering: "Đang giao hàng", money_collect_delivering: "Đang thu tiền giao hàng", delivered: "Đã giao hàng",
  delivery_fail: "Giao hàng chưa thành công", waiting_to_return: "Chờ trả hàng", return: "Trả hàng",
  return_transporting: "Đang vận chuyển hàng trả", return_sorting: "Đang phân loại hàng trả", returning: "Đang trả hàng",
  return_fail: "Trả hàng chưa thành công", returned: "Đã trả hàng", cancel: "GHN đã hủy", lost: "Thất lạc",
  damage: "Hư hỏng", scrap: "Đã tiêu hủy", exception: "Sự cố vận chuyển",
}));

export const ghnStatusLabel = (status: string | null) => status
  ? ghnLabels.get(status) ?? "Trạng thái GHN chưa được hỗ trợ" : "Chưa có dữ liệu";

const errorMessages = new Map(Object.entries({
  AUTH_REQUIRED: "Vui lòng đăng nhập để quản lý vận đơn.",
  AUTH_INVALID: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.",
  AUTH_FORBIDDEN: "Tài khoản này không có quyền quản lý vận đơn.",
  SHIPMENT_ADMIN_INVALID: "Tài khoản quản trị không hợp lệ.",
  SHIPMENT_ID_INVALID: "Mã đơn hàng hoặc mã vận đơn không hợp lệ.",
  SHIPMENT_INPUT_NOT_ALLOWED: "Yêu cầu vận đơn có dữ liệu không được phép.",
  SHIPMENT_ORDER_NOT_FOUND: "Không tìm thấy đơn hàng.",
  SHIPMENT_NOT_FOUND: "Không tìm thấy vận đơn thuộc đơn hàng này.",
  SHIPMENT_ACTIVE: "Đơn đã có vận đơn hoạt động. Kiểm tra lịch sử và đối soát bản ghi hiện có khi cần.",
  SHIPMENT_ORDER_INELIGIBLE: "Chỉ đơn đã xác nhận hoặc đang đóng gói mới có thể tạo vận đơn.",
  SHIPMENT_ORDER_STATUS_CONFLICT: "Vận đơn đang hoạt động hoặc chưa được xác minh. Chưa thể chuyển trạng thái đơn hàng.",
  SHIPMENT_LEGACY_RESULT_UNVERIFIED: "Kết quả lần tạo cũ chưa được xác minh với GHN. Đơn đang bị khóa tạo lại và hủy.",
  GHN_SHIPMENT_REJECTED: "Lần tạo cũ từng bị GHN từ chối và cần xác minh kết quả.",
  SHIPMENT_RECONCILE_INELIGIBLE: "Trạng thái hiện tại không hỗ trợ đối soát vận đơn.",
  SHIPMENT_SCOPE_MISMATCH: "Shop hoặc môi trường GHN hiện tại không khớp vận đơn đã lưu.",
  SHIPMENT_QUOTE_SCOPE_MISMATCH: "Báo giá thiếu thông tin môi trường hoặc khác môi trường, shop hay kho gửi hiện tại.",
  SHIPMENT_SNAPSHOT_REQUIRED: "Đơn thiếu địa chỉ hoặc báo giá vận chuyển đã chốt.",
  SHIPMENT_ADDRESS_INVALID: "Địa chỉ nhận hàng đã chốt không hợp lệ.",
  SHIPMENT_PHONE_INVALID: "Số điện thoại nhận hàng đã chốt không hợp lệ.",
  SHIPMENT_QUOTE_INVALID: "Dữ liệu báo giá hoặc kiện hàng đã chốt không hợp lệ.",
  SHIPMENT_PAYMENT_INVALID: "Thông tin thanh toán cần được xác minh trước khi tạo vận đơn.",
  SHIPMENT_DISABLED:"Tính năng tạo, đối soát và hủy vận đơn GHN chưa được bật.",
  SHIPMENT_SCHEMA_NOT_READY: "Cơ sở dữ liệu vận đơn chưa sẵn sàng.",
  GHN_SHIPMENT_NOT_CONFIGURED: "Cấu hình GHN chưa sẵn sàng cho thao tác này.",
  GHN_PRODUCTION_WRITE_DISABLED: "Chưa bật quyền tạo và hủy vận đơn GHN Production.",
  GHN_SHIPMENT_PICKUP_UNVERIFIED: "Chưa xác minh được kho gửi với danh mục GHN.",
  GHN_SHIPMENT_ADDRESS_UNVERIFIED: "Chưa xác minh được địa chỉ nhận với danh mục GHN.",
  SHIPMENT_RESERVATION_UNCONFIRMED: "Chưa xác nhận được lần tạo vận đơn. Hãy kiểm tra lịch sử trước khi thao tác tiếp.",
  SHIPMENT_RESULT_UNCONFIRMED: "Chưa xác nhận được kết quả đã lưu. Hãy kiểm tra lịch sử và đối soát vận đơn hiện có.",
  GHN_SHIPMENT_TIMEOUT: "GHN phản hồi quá thời gian chờ. Kết quả vẫn cần đối soát.",
  GHN_SHIPMENT_UNAVAILABLE: "Chưa kết nối được với GHN. Kết quả vẫn cần đối soát.",
  GHN_SHIPMENT_INVALID_RESPONSE: "Phản hồi từ GHN thiếu dữ liệu xác minh. Vui lòng đối soát lại.",
  GHN_SHIPMENT_UNCERTAIN: "Kết quả GHN còn chưa rõ. Vui lòng đối soát vận đơn hiện có.",
  GHN_SHIPMENT_NOT_FOUND: "GHN chưa tìm thấy vận đơn. Hãy chờ và đối soát lại thủ công.",
  GHN_SHIPMENT_IDENTITY_MISMATCH: "Dữ liệu GHN không khớp với vận đơn đang đối soát.",
  GHN_SHIPMENT_REJECTION_UNVERIFIED: "GHN báo từ chối nhưng chưa xác nhận được kết quả. Vui lòng đối soát.",
  SHIPMENT_CANCEL_INELIGIBLE:"Đơn hàng hoặc vận đơn hiện tại chưa đủ điều kiện hủy.",
  SHIPMENT_CANCEL_RESERVATION_UNCONFIRMED:"Chưa xác nhận được lần hủy vận đơn. Vui lòng tải lại lịch sử và đối soát.",
  SHIPMENT_CANCEL_RESULT_UNCONFIRMED:"Chưa xác nhận được kết quả lưu lần hủy. Vui lòng đối soát vận đơn.",
  SHIPMENT_CANCEL_SCHEMA_NOT_READY: "Cơ sở dữ liệu chưa sẵn sàng để theo dõi yêu cầu hủy vận đơn.",
  SHIPMENT_CANCEL_DISPATCH_UNCONFIRMED: "Chưa xác nhận được quyền gửi yêu cầu hủy. Hãy đối soát theo mã yêu cầu.",
  SHIPMENT_CANCEL_REQUEST_CONFLICT: "Mã yêu cầu hủy đã được sử dụng cho vận đơn khác.",
  SHIPMENT_CANCEL_REQUEST_NOT_FOUND: "Chưa ghi nhận mã yêu cầu hủy này.",
  GHN_CANCEL_PREFLIGHT_UNVERIFIED:"Chưa xác minh được thông tin vận đơn. Yêu cầu hủy chưa được gửi tới GHN.",
  GHN_CANCEL_INELIGIBLE:"Trạng thái vận đơn hiện tại không đủ điều kiện hủy tại GHN.",
  GHN_CANCEL_REJECTED:"GHN đã từ chối yêu cầu hủy. Cần kiểm tra và xác minh kết quả trước khi thao tác tiếp.",
  GHN_CANCEL_UNCONFIRMED:"Chưa xác nhận được kết quả hủy vận đơn. Vui lòng đối soát lại.",
  GHN_CANCEL_UNCERTAIN:"GHN chưa trả về kết quả hủy có thể xác minh. Vui lòng đối soát vận đơn.",
  GHN_CANCEL_INVALID_RESPONSE:"Phản hồi hủy vận đơn từ GHN không hợp lệ hoặc không khớp mã vận đơn. Chưa thể xác nhận kết quả hủy.",
  SHIPMENT_RETURN_TO_PACKING_BLOCKED:"Chưa đủ điều kiện đưa đơn hàng về đóng gói. Hãy kiểm tra và đối soát lịch sử vận đơn.",
}));

export const shipmentCodeMessage = (code: string | null | undefined) => code
  ? errorMessages.get(code) ?? "Có lỗi xử lý vận đơn. Vui lòng kiểm tra lại lịch sử." : null;

const httpMessages: Record<number, string> = {
  400: "Yêu cầu vận đơn không hợp lệ.", 401: "Vui lòng đăng nhập lại.",
  403: "Bạn không có quyền quản lý vận đơn.", 404: "Không tìm thấy đơn hàng hoặc vận đơn.",
  409: "Dữ liệu vận đơn đã thay đổi. Vui lòng tải lại lịch sử.",
  422: "Đơn hàng chưa đủ điều kiện tạo vận đơn.", 503: "Dịch vụ vận đơn chưa sẵn sàng.",
};

export function shipmentErrorMessage(error: ShipmentApiError) {
  if (error.kind === "timeout") return "Máy chủ phản hồi quá thời gian chờ.";
  if (error.kind === "network") return "Mất kết nối với máy chủ.";
  if (error.kind === "contract") return "Phản hồi từ máy chủ thiếu dữ liệu xác minh.";
  return shipmentCodeMessage(error.code) ?? httpMessages[error.status ?? 0] ?? "Không thể xử lý yêu cầu vận đơn lúc này.";
}

const noCreateByCode = new Map(Object.entries({
  SHIPMENT_ID_INVALID: 400, SHIPMENT_INPUT_NOT_ALLOWED: 400, AUTH_REQUIRED: 401, AUTH_INVALID: 401,
  AUTH_FORBIDDEN: 403, SHIPMENT_ADMIN_INVALID: 403, SHIPMENT_ORDER_NOT_FOUND: 404,
  SHIPMENT_ORDER_INELIGIBLE: 409, SHIPMENT_QUOTE_SCOPE_MISMATCH: 409,
  SHIPMENT_SNAPSHOT_REQUIRED: 422, SHIPMENT_ADDRESS_INVALID: 422, SHIPMENT_PHONE_INVALID: 422,
  SHIPMENT_QUOTE_INVALID: 422, SHIPMENT_PAYMENT_INVALID: 422,
  SHIPMENT_DISABLED: 503, SHIPMENT_SCHEMA_NOT_READY: 503, GHN_SHIPMENT_NOT_CONFIGURED: 503,
  GHN_PRODUCTION_WRITE_DISABLED: 503,
  GHN_SHIPMENT_PICKUP_UNVERIFIED: 503, GHN_SHIPMENT_ADDRESS_UNVERIFIED: 503,
}));

export const isDefiniteCreateError = (error: ShipmentApiError) => error.kind === "api" && error.code !== undefined
  && error.status !== undefined && noCreateByCode.get(error.code) === error.status;

export const canReconcileShipment = (row: Shipment) =>
  [
    "CREATING",
    "UNKNOWN",
    "CREATED",
    "CANCELLING",
    "CANCEL_UNKNOWN",
  ].includes(row.trang_thai_xu_ly);

export const isVerifiedShipment = (row: Shipment) => row.trang_thai_xu_ly === "CREATED"
  && Boolean(row.ghn_order_code && row.trang_thai_ghn && !row.last_error_code);
  const cancellableGhnStatuses = new Set([
  "ready_to_pick",
  "picking",
  "money_collect_picking",
]);

export const canCancelShipment = (row: Shipment) =>
  row.is_active === 1 &&
  isVerifiedShipment(row) &&
  row.trang_thai_ghn !== null &&
  cancellableGhnStatuses.has(row.trang_thai_ghn);

export const isVerifiedCancelledShipment = (row: Shipment) =>
  row.trang_thai_xu_ly === "CANCELLED" &&
  row.is_active === 0 &&
  row.trang_thai_ghn === "cancel" &&
  Boolean(
    row.ghn_order_code &&
    row.cancelled_at &&
    !row.last_error_code
  );

export function shipmentFailureBlock(rows: readonly Shipment[]) {
  const unverified = rows.filter(row => row.trang_thai_xu_ly === "FAILED" && row.last_error_code !== "GHN_SHIPMENT_PICKUP_UNVERIFIED"
    && row.last_error_code !== "GHN_SHIPMENT_ADDRESS_UNVERIFIED");
  if (unverified.some(row => row.last_error_code === "GHN_SHIPMENT_REJECTED")) {
    return shipmentCodeMessage("SHIPMENT_LEGACY_RESULT_UNVERIFIED");
  }
  return unverified.length ? "Chưa xác minh được kết quả của lần tạo vận đơn thất bại trước đó." : null;
}


export function shipmentReturnToPackingBlock(
  rows: readonly Shipment[] | undefined,
  uncertain: boolean,
  busy: boolean
): string | null {
  if (busy || uncertain) {
    return "Hãy xác minh kết quả vận đơn trước khi đưa đơn về đóng gói.";
  }

  if (!rows) {
    return "Cần tải được lịch sử vận đơn trước khi đưa đơn về đóng gói.";
  }

  const failureBlock =
    shipmentFailureBlock(rows);

  if (failureBlock) {
    return failureBlock;
  }

  if (
    rows.some(row => row.is_active === 1)
  ) {
    return "Đơn vẫn còn vận đơn hoạt động. Chưa thể quay lại đóng gói.";
  }

  const hasVerifiedCancellation =
    rows.some(isVerifiedCancelledShipment);

  const hasUnverifiedResult =
    rows.some(row => {
      if (
        row.trang_thai_xu_ly === "CANCELLED"
      ) {
        return !isVerifiedCancelledShipment(row);
      }

      if (
        row.trang_thai_xu_ly === "FAILED"
      ) {
        return (
          row.is_active !== 0 ||
          row.ghn_order_code !== null ||
          ![
            "GHN_SHIPMENT_PICKUP_UNVERIFIED",
            "GHN_SHIPMENT_ADDRESS_UNVERIFIED",
          ].includes(row.last_error_code ?? "")
        );
      }

      return true;
    });

  if (
    !hasVerifiedCancellation ||
    hasUnverifiedResult
  ) {
    return "Chỉ được quay lại đóng gói khi vận đơn GHN đã được xác nhận hủy.";
  }

  return null;
}


const notShipping = new Set([
  "waiting_to_return", "return", "return_transporting", "return_sorting", "returning", "return_fail", "returned",
  "cancel", "lost", "damage", "scrap", "exception",
]);

export function shipmentStatusBlock(next: OrderStatus, rows: readonly Shipment[] | undefined, uncertain: boolean, busy: boolean) {
  if (next !== "CANCELLED" && next !== "SHIPPING" && next !== "COMPLETED") return null;
  if (busy || uncertain) return "Hãy xác minh kết quả vận đơn trước khi chuyển trạng thái này.";
  if (!rows) return "Cần tải được lịch sử vận đơn trước khi chuyển trạng thái này.";
  const failureBlock = shipmentFailureBlock(rows);
  if (failureBlock) return failureBlock;
  const active = rows.find(row => row.is_active === 1);
  if (!active) return null;
  if (next === "CANCELLED") return "Đơn đang có vận đơn hoạt động. Chưa thể hủy đơn EVA.";
  if (!isVerifiedShipment(active)) return "Hãy đối soát vận đơn GHN trước khi chuyển trạng thái này.";
  if (next === "COMPLETED" && active.trang_thai_ghn !== "delivered") return "GHN chưa xác nhận đã giao hàng.";
  if (active.trang_thai_ghn && notShipping.has(active.trang_thai_ghn)) return "Trạng thái GHN hiện tại không cho phép chuyển sang giao hàng.";
  return null;
}

function minorUnits(value: string | number | null) {
  const match = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(String(value));
  return match ? BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0")) : null;
}

export function getShipmentPayment(order: OrderDetail): { cod: string | number | null; reason?: string } {
  if (order.phuong_thuc === "BANKING" && order.trang_thai_thanh_toan === "PAID" && !order.banking?.verified) {
    return { cod: null, reason: "Thanh toán chuyển khoản chưa được xác minh." };
  }
  const total = minorUnits(order.tong_tien);
  if (total === null || total !== minorUnits(order.so_tien)) {
    return { cod: null, reason: "Số tiền thanh toán thiếu hoặc chưa khớp tổng đơn hàng." };
  }
  if (order.phuong_thuc === "COD" && order.trang_thai_thanh_toan === "PENDING" && order.ma_giao_dich == null
    && total % 100n === 0n && total <= 5_000_000_000n) return { cod: order.tong_tien };
  if (order.phuong_thuc && ["BANKING", "MOMO", "VNPAY"].includes(order.phuong_thuc)
    && order.trang_thai_thanh_toan === "PAID" && order.ma_giao_dich?.trim()) return { cod: 0 };
  return { cod: null, reason: "Thanh toán của đơn chưa đủ điều kiện tạo vận đơn." };
}

const currency = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const vietnamDateTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short",
});

export const shipmentMoney = (amount: string | number | null) => amount === null ? "Chưa có dữ liệu" : `${currency.format(Number(amount))} ₫`;
export const shipmentDateTime = (value: string | null) => value ? vietnamDateTime.format(new Date(value)) : "Chưa có dữ liệu";


import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import {
  cancelOrderShipment,
  createOrderShipment,
  getOrderShipmentCancelAttempt,
  getOrderShipments,
  getShipmentApiError,
  isCancelRequestId,
  orderIdentifier,
  reconcileOrderShipment,
  reconcileOrderShipmentCancelAttempt,
} from "../../services/shipmentService";

import type {
  CancelAttempt,
  ShipmentApiError,
  ShipmentHistory,
} from "../../types/shipment";

import {
  canCancelShipment,
  canReconcileShipment,
  shipmentFailureBlock,
  isDefiniteCreateError,
  isVerifiedShipment,
  isVerifiedCancelledShipment,
  shipmentCodeMessage,
  shipmentErrorMessage,
} from "../utils/shipmentPresentation";

type Operation =
  | "create"
  | "reconcile"
  | "cancel";

type Action =
  | { type: "create" }
  | { type: "reconcile"; shipmentId: string }
  | { type: "cancel"; shipmentId: string };

type Notice = {
  tone: "success" | "warning" | "error";
  text: string;
  code?: string;
  cancellationConfirmed?: boolean;
};

// Giữ nguyên marker Create của nhóm 4C.3.
const markerPrefix = "eva_shipment_pending:";

// Marker Cancel riêng biệt.
const cancelMarkerPrefix = "eva_shipment_cancel_pending:";

const operations = new Map<string, Operation>();
const listeners = new Set<() => void>();

function publish() {
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  window.addEventListener("storage", listener);

  return () => {
    listeners.delete(listener);

    window.removeEventListener(
      "storage",
      listener
    );
  };
}

// ================================
// CREATE MARKER
// ================================

function readMarker(id: string) {
  try {
    return localStorage.getItem(
      markerPrefix + id
    ) === "1"
      ? "pending"
      : "clear";
  } catch {
    return "unavailable";
  }
}

function keepMarker(id: string) {
  try {
    localStorage.setItem(
      markerPrefix + id,
      "1"
    );

    return true;
  } catch {
    return false;
  }
}

function clearMarker(id: string) {
  try {
    localStorage.removeItem(
      markerPrefix + id
    );
  } catch {
    // Không tự mở khóa nếu storage lỗi.
  }
}

// ================================
// CANCEL MARKER
// ================================

type CancelMarker = { key: string; value: string; shipmentId: string; requestId?: string };

function cancelMarkers(orderId: string): CancelMarker[] | null {
  const prefix = cancelMarkerPrefix + orderId;
  const markers: CancelMarker[] = [];
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key || (key !== prefix && !key.startsWith(prefix + ":"))) continue;
      const value = localStorage.getItem(key);
      if (value === null) continue;
      const legacyId = orderIdentifier(value);
      if (legacyId) {
        markers.push({ key, value, shipmentId: legacyId });
        continue;
      }
      const data = JSON.parse(value);
      const shipmentId = orderIdentifier(data?.shipmentId);
      if (data?.orderId !== orderId || !shipmentId || !isCancelRequestId(data.requestId)
          || key !== `${prefix}:${data.requestId}`) return null;
      markers.push({ key, value, shipmentId, requestId: data.requestId });
    }
    return markers;
  } catch {
    return null;
  }
}

function readCancelMarker(orderId: string) {
  const markers = cancelMarkers(orderId);
  return markers ? [...new Set(markers.map(item => item.shipmentId))].sort().join(",") : "unavailable";
}

function newCancelRequestId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const value = [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
  return [value.slice(0, 8), value.slice(8, 12), value.slice(12, 16), value.slice(16, 20), value.slice(20)].join("-");
}

function keepCancelMarker(orderId: string, shipmentId: string, legacy = false): CancelMarker | null {
  try {
    const suffix = newCancelRequestId();
    const key = `${cancelMarkerPrefix}${orderId}:${suffix}`;
    const value = legacy ? shipmentId : JSON.stringify({ orderId, shipmentId, requestId: suffix });
    localStorage.setItem(key, value);
    return { key, value, shipmentId, requestId: legacy ? undefined : suffix };
  } catch {
    return null;
  }
}

function clearCancelMarker({ key, value }: CancelMarker) {
  try {
    if (localStorage.getItem(key) !== value) return false;
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function cancelAttemptNotice(attempt: CancelAttempt): Notice {
  const reason = attempt.result_code ?? undefined;
  switch (attempt.status) {
    case "CANCELLED":
      return { tone: "success", cancellationConfirmed: true, text: "GHN đã xác nhận hủy vận đơn. Đơn hàng EVA chưa bị hủy." };
    case "NOT_SENT":
      return { tone: "warning", code: reason, text: "Backend đã xác nhận yêu cầu hủy này chưa được gửi tới GHN." };
    case "REJECTED":
      return { tone: "warning", code: reason, text: "GHN đã từ chối yêu cầu hủy. Hãy đồng bộ trạng thái trước khi thao tác tiếp." };
    default:
      return { tone: "warning", code: reason, text: shipmentCodeMessage(reason)
        ?? "Chưa xác định được kết quả hủy. Hãy đối soát yêu cầu hiện có." };
  }
}

export const isShipmentBusy = (
  id: string
) => operations.has(id);

// ================================
// MAIN HOOK
// ================================

export function useOrderShipments(
  orderId: string | null,
  refreshOrder: (id: string) => void
) {
  const [revisions, setRevisions] =
    useState<Record<string, number>>({});

  const revision = orderId
    ? revisions[orderId] ?? 0
    : 0;

  const request = useMemo(
    () => ({
      orderId,
      revision,
    }),
    [orderId, revision]
  );

  const [result, setResult] = useState<{
    request: typeof request;
    rows?: ShipmentHistory;
    error?: ShipmentApiError;
  }>();

  const [notices, setNotices] =
    useState<Record<
      string,
      Notice | undefined
    >>({});

  const busy = useSyncExternalStore(
    subscribe,
    () =>
      orderId
        ? operations.get(orderId) ?? null
        : null
  );

  const marker = useSyncExternalStore(
    subscribe,
    () =>
      orderId
        ? readMarker(orderId)
        : "clear"
  );

  const cancelMarker = useSyncExternalStore(
    subscribe,
    () =>
      orderId
        ? readCancelMarker(orderId)
        : ""
  );

  // ================================
  // LOAD SHIPMENT HISTORY
  // ================================

  useEffect(() => {
    const id = request.orderId;

    if (!id) return;

    const controller =
      new AbortController();
    const pendingCancellations = cancelMarkers(id);
    const cancelKey = cancelMarkerPrefix + id;
    const refreshOnStorageChange = (event: StorageEvent) => {
      if (event.key !== null && event.key !== cancelKey && !event.key.startsWith(cancelKey + ":")) return;
      controller.abort();
      setRevisions(previous => ({ ...previous, [id]: (previous[id] ?? 0) + 1 }));
    };
    window.addEventListener("storage", refreshOnStorageChange);

    void getOrderShipments(
      id,
      controller.signal
    )
      .then(rows => {
        if (controller.signal.aborted) {
          return;
        }

        if (!isShipmentBusy(id)) {
          // Giữ cơ chế xác minh Create cũ.
          if (
            readMarker(id) === "pending" &&
            rows.some(isVerifiedShipment)
          ) {
            clearMarker(id);
            publish();
          }

          for (const pendingCancel of pendingCancellations ?? []) {
            const historyConfirms = rows.some(row => row.ma_van_don === pendingCancel.shipmentId
              && isVerifiedCancelledShipment(row));
            if (!pendingCancel.requestId) {
              if (historyConfirms && clearCancelMarker(pendingCancel)) publish();
              continue;
            }
            void getOrderShipmentCancelAttempt(id, pendingCancel.shipmentId, pendingCancel.requestId, controller.signal)
              .then(({ attempt }) => {
                if (controller.signal.aborted || isShipmentBusy(id)) return;
                const confirmed = attempt.status === "NOT_SENT" || attempt.status === "REJECTED"
                  || (attempt.status === "CANCELLED" && historyConfirms);
                if (confirmed && clearCancelMarker(pendingCancel)) {
                  setNotices(previous => ({ ...previous, [id]: cancelAttemptNotice(attempt) }));
                  publish();
                }
              })
              .catch(() => { /* Retain the marker until valid proof is available. */ });
          }
        }

        setResult({
          request,
          rows,
        });
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setResult({
            request,
            error: getShipmentApiError(
              error,
              id
            ),
          });
        }
      });

    return () => {
      controller.abort();
      window.removeEventListener("storage", refreshOnStorageChange);
    };
  }, [request]);

  const current =
    result?.request === request
      ? result
      : undefined;

  const rows = current?.rows;

  const createUncertain =
    marker === "pending" &&
    !rows?.some(isVerifiedShipment);

  const cancelUncertain =
    cancelMarker !== "";

  const storageUnavailable =
    marker === "unavailable" ||
    cancelMarker === "unavailable";

  const uncertain =
    createUncertain ||
    cancelUncertain ||
    storageUnavailable;

  // ================================
  // RELOAD
  // ================================

  const reload = (
    id: string | null = orderId
  ) => {
    if (id) {
      setRevisions(previous => ({
        ...previous,
        [id]:
          (previous[id] ?? 0) + 1,
      }));
    }
  };

  // ================================
  // SHIPMENT OPERATIONS
  // ================================

  async function run(action: Action) {
    if (!orderId || isShipmentBusy(orderId)) return;
    const id = orderId;
    const createMarker = readMarker(id);
    const stored = cancelMarkers(id);
    if (!stored || createMarker === "unavailable") return;
    const target = action.type === "create" ? undefined : rows?.find(row => row.ma_van_don === action.shipmentId);
    const matching = action.type === "create" ? [] : stored.filter(item => item.shipmentId === action.shipmentId);
    const tracked = matching.filter((item): item is CancelMarker & { requestId: string } => item.requestId !== undefined);
    const legacyCancellation = action.type === "reconcile" && tracked.length === 0
      && (matching.length > 0 || target?.trang_thai_xu_ly === "CANCELLING" || target?.trang_thai_xu_ly === "CANCEL_UNKNOWN");

    if (action.type === "create"
        && (!rows || createMarker === "pending" || stored.length || rows.some(row => row.is_active === 1) || shipmentFailureBlock(rows))) return;
    if (action.type === "cancel"
        && (!rows || createMarker === "pending" || stored.length || shipmentFailureBlock(rows) || !target || !canCancelShipment(target))) return;
    if (action.type === "reconcile" && (matching.length === 0 && (!target || !canReconcileShipment(target))
        || stored.length > 0 && matching.length === 0)) return;

    const showNotice = (notice?: Notice) => setNotices(previous => ({ ...previous, [id]: notice }));
    const ownCancelMarker = action.type === "cancel" ? keepCancelMarker(id, action.shipmentId) : null;
    const saved = action.type === "cancel" ? ownCancelMarker !== null
      : tracked.length > 0 || (legacyCancellation
        ? matching.length > 0 || keepCancelMarker(id, action.shipmentId, true) !== null
        : keepMarker(id));

    if (!saved) {
      showNotice({ tone: "error", text: "Trình duyệt chưa cho phép lưu trạng thái chờ xác minh vận đơn." });
      return;
    }

    operations.set(id, action.type);
    publish();
    showNotice();

    const reportAttempt = (marker: CancelMarker, attempt: CancelAttempt) => {
      if (attempt.status === "NOT_SENT" || attempt.status === "REJECTED") clearCancelMarker(marker);
      showNotice(cancelAttemptNotice(attempt));
    };

    try {
      if (action.type === "cancel" && ownCancelMarker?.requestId) {
        const result = await cancelOrderShipment(id, action.shipmentId, ownCancelMarker.requestId);
        reportAttempt(ownCancelMarker, result.attempt);
      } else if (action.type === "reconcile" && tracked.length > 0) {
        const responses = await Promise.allSettled(tracked.map(async marker => {
          const result = await reconcileOrderShipmentCancelAttempt(id, marker.shipmentId, marker.requestId);
          reportAttempt(marker, result.attempt);
        }));
        const refused = responses.find(response => response.status === "rejected");
        if (refused?.status === "rejected") throw refused.reason;
      } else {
        const response = action.type === "create"
          ? await createOrderShipment(id) : await reconcileOrderShipment(id, action.shipmentId);
        if (response.status === 202) {
          showNotice({ tone: "warning", text: shipmentCodeMessage(response.code) ?? "Chưa xác minh được kết quả GHN.",
            code: response.code });
        } else if (isVerifiedCancelledShipment(response.data)) {
          if (!legacyCancellation) clearMarker(id);
          showNotice({ tone: "success", cancellationConfirmed: true, text: "GHN đã xác nhận hủy vận đơn. Đơn hàng EVA chưa bị hủy." });
        } else if (legacyCancellation) {
          showNotice({ tone: "warning", code: "GHN_CANCEL_UNCONFIRMED",
            text: "Đã đồng bộ thông tin GHN nhưng chưa có đủ bằng chứng xác nhận kết quả hủy. Vận đơn vẫn được bảo vệ." });
        } else {
          showNotice({ tone: "success", text: action.type === "create" ? "Đã tạo vận đơn GHN." : "Đã cập nhật kết quả đối soát vận đơn." });
        }
      }
    } catch (error) {
      const info = getShipmentApiError(error, id, action.type === "create" ? undefined : action.shipmentId);
      const definiteCreate = action.type === "create" && isDefiniteCreateError(info);
      const disabledProductionCancel = action.type === "cancel" && info.kind === "api"
        && info.status === 503 && info.code === "GHN_PRODUCTION_WRITE_DISABLED";
      if (definiteCreate) clearMarker(id);
      if (disabledProductionCancel && ownCancelMarker) clearCancelMarker(ownCancelMarker);

      const message = shipmentErrorMessage(info);
      const ambiguous = !definiteCreate && !disabledProductionCancel && (action.type === "cancel" || legacyCancellation || tracked.length > 0
        || info.kind !== "api" || !info.status || info.status >= 500);
      showNotice(ambiguous
        ? { tone: "warning", text: `Chưa xác định được kết quả. ${message} Hãy kiểm tra lịch sử và đối soát vận đơn hiện có.`, code: info.code }
        : { tone: info.code === "SHIPMENT_ACTIVE" ? "warning" : "error", text: message, code: info.code });
    } finally {
      operations.delete(id);
      reload(id);
      refreshOrder(id);
      publish();
    }

    return true;
  }

  // ================================
  // RETURN STATE
  // ================================

  const notice = orderId ? notices[orderId] : undefined;
  const visibleNotice: Notice | undefined = notice?.cancellationConfirmed && cancelUncertain
    ? { tone: "warning", text: "Cần tải lịch sử để xác minh kết quả hủy vận đơn." }
    : notice;
  return {
    rows,

    error: current?.error,

    loading:
      orderId !== null &&
      !current,

    busy,

    uncertain,

    createUncertain,

    cancelUncertain,

    pendingCancelShipmentIds: cancelMarker && cancelMarker !== "unavailable" ? cancelMarker.split(",") : [],

    storageUnavailable,

    notice: visibleNotice,

    reload: () => {
      if (orderId) {
        setNotices(previous => ({
          ...previous,
          [orderId]: undefined,
        }));
      }

      reload();
    },

    run,
  };
}

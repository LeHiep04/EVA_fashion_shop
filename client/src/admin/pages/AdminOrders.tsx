
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Search,
  RefreshCw,
  ShoppingBag,
  Clock,
  Truck,
  CheckCircle,
  XCircle,
  Eye,
  X,
  Save,
  Package,
} from "lucide-react";

import {
  getOrders,
  getOrderById,
  getOrderStats,
  getOrderApiError,
  updateOrderStatus,
  type OrderApiError,
} from "../../services/orderService";

import type {
  AdminOrderId,
  Order,
  OrderDetail,
  OrderStats,
  OrderStatus,
  OrderStatusChange,
} from "../../types/order";

import { getOrderPaymentStatusLabel, getOrderStatusLabel, orderStatusLabels } from "../../utils/orderStatus";
import { notifyFlashSaleChanged } from "../../hooks/useFlashSale";

import OrderShippingInfo from "../../components/common/OrderShippingInfo";
import { orderIdentifier } from "../../services/shipmentService";
import OrderShipmentPanel from "../components/OrderShipmentPanel";
import { isShipmentBusy, useOrderShipments } from "../hooks/useOrderShipments";
import {
  shipmentStatusBlock,
  shipmentReturnToPackingBlock,
} from "../utils/shipmentPresentation";

import "../styles/orders.css";

type StatusFilter = "ALL" | OrderStatus;

const emptyStats: OrderStats = {
  tong_don: 0,
  cho_xac_nhan: 0,
  da_xac_nhan: 0,
  dang_dong_goi: 0,
  dang_giao: 0,
  hoan_thanh: 0,
  da_huy: 0,
};

const statByStatus: Record<OrderStatus, keyof OrderStats> = {
  PENDING: "cho_xac_nhan",
  CONFIRMED: "da_xac_nhan",
  PACKING: "dang_dong_goi",
  SHIPPING: "dang_giao",
  COMPLETED: "hoan_thanh",
  CANCELLED: "da_huy",
};

const paymentLabels: Record<string, string> = {
  COD: "Thanh toán khi nhận hàng",
  BANKING: "Chuyển khoản",
  MOMO: "Ví MoMo",
  VNPAY: "VNPay",
};

const formatCurrency = (value: number | string | null | undefined) =>
  `${new Intl.NumberFormat("vi-VN").format(Number(value || 0))} ₫`;

const formatDate = (value: string) =>
  new Date(value).toLocaleString("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  });

function AdminOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadedStats, setStats] = useState<OrderStats | null>(null);
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");

  const [selectedOrder, setSelectedOrder] =
    useState<OrderDetail | null>(null);

  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | "">("");

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [loadError, setLoadError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [updateError, setUpdateError] = useState<OrderApiError | null>(null);
  const [message, setMessage] = useState("");
  const listRequest = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const visibleOrderId = useRef<string | null>(null);
  const statusSaving = useRef(false);
  const stats = loadedStats ?? emptyStats;
  const nextStatuses = selectedOrder?.trang_thai_tiep_theo ?? [];
  const selectedOrderId = orderIdentifier(selectedOrder?.ma_dh);

  const loadData = useCallback(async () => {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setLoading(true);
    setLoadError("");

    const [orderData, statsData] = await Promise.allSettled([
      getOrders({ keyword, status }, controller.signal),
      getOrderStats(controller.signal),
    ]);
    if (controller.signal.aborted) return;

    const errors = [];
    if (orderData.status === "fulfilled") setOrders(orderData.value);
    else {
      const error = getOrderApiError(orderData.reason, "Máy chủ chưa trả danh sách đơn hàng.");
      errors.push(`Không làm mới được danh sách đơn hàng. ${error.message}`);
    }
    if (statsData.status === "fulfilled") setStats(statsData.value);
    else {
      const error = getOrderApiError(statsData.reason, "Máy chủ chưa trả thống kê đơn hàng.");
      errors.push(`Không làm mới được thống kê. ${error.message}`);
    }
    setLoadError(errors.join(" "));
    setLoading(false);
  }, [keyword, status]);

  useEffect(() => {
    const timer = setTimeout(() => void loadData(), 300);
    return () => {
      clearTimeout(timer);
      listRequest.current?.abort();
    };
  }, [loadData]);

  useEffect(() => () => {
    visibleOrderId.current = null;
    detailRequest.current?.abort();
  }, []);

  const loadDetail = async (id: string) => {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setDetailLoading(true);
    setDetailError("");

    try {
      const detail = await getOrderById(id, controller.signal);
      if (controller.signal.aborted || visibleOrderId.current !== id) return;
      if (orderIdentifier(detail.ma_dh) !== id) throw new Error("Mã đơn trong phản hồi không khớp với đơn đã chọn.");
      setSelectedOrder(detail);
      setSelectedStatus("");
      setUpdateError((error) => error?.status === 409 ? null : error);
    } catch (error) {
      if (!controller.signal.aborted) {
        const info = getOrderApiError(error, "Máy chủ chưa trả chi tiết đơn hàng.");
        setDetailError(`Không làm mới được chi tiết đơn hàng. ${info.message}`);
      }
    } finally {
      if (!controller.signal.aborted) setDetailLoading(false);
    }
  };

  const shipments = useOrderShipments(selectedOrderId, id => {
    if (visibleOrderId.current === id) void loadDetail(id);
  });
  const legacyWithoutShipmentSchema = selectedOrder && selectedOrder.shipping_quote_snapshot?.provider !== "GHN"
    && shipments.error?.code === "SHIPMENT_SCHEMA_NOT_READY";
  const historyForStatus = shipments.rows ?? (legacyWithoutShipmentSchema ? [] : undefined);
  const statusBlock = (next: OrderStatus) => {
    if (selectedOrder?.phuong_thuc === "BANKING") {
      if (next === "CANCELLED" && !selectedOrder.banking?.cancellable) {
        return "Đơn chuyển khoản cần đối soát trước khi hủy.";
      }
      if (next !== "CANCELLED" && !selectedOrder.banking?.verified) {
        return "Thanh toán chuyển khoản chưa được xác minh.";
      }
    }
    if (shipments.busy) {
      return "Đang xử lý vận đơn GHN. Vui lòng chờ kết quả trước khi cập nhật đơn hàng.";
    }

    if (shipments.cancelUncertain) {
      return "Kết quả hủy vận đơn chưa được xác minh. Hãy đối soát trước khi cập nhật đơn hàng.";
    }

    if (detailError) {
      return "Cần làm mới chi tiết đơn hàng trước khi cập nhật trạng thái.";
    }
    if (
      selectedOrder?.trang_thai === "SHIPPING" &&
      next === "PACKING"
    ) {
      return shipmentReturnToPackingBlock(
        shipments.rows,
        shipments.uncertain,
        Boolean(shipments.busy)
      );
    }
    const shipmentBlock = shipmentStatusBlock(
      next,
      historyForStatus,
      shipments.uncertain,
      Boolean(shipments.busy)
    );

    if (shipmentBlock) {
      return shipmentBlock;
    }

    const usesGhn =
      selectedOrder?.shipping_quote_snapshot?.provider === "GHN";

    const hasActiveShipment =
      shipments.rows?.some(
        row => row.is_active === 1
      );

    if (
      usesGhn &&
      (next === "SHIPPING" || next === "COMPLETED") &&
      !hasActiveShipment
    ) {
      return "Đơn có báo giá GHN cần vận đơn đang hoạt động và đã được xác minh.";
    }

    return null;
  };
  const blockedStatuses = nextStatuses.map(value => ({ value, reason: statusBlock(value) }));
  const selectedStatusBlocked = Boolean(selectedStatus && statusBlock(selectedStatus));

  const handleViewDetail = (value: AdminOrderId) => {
    const id = orderIdentifier(value);
    if (!id) {
      setDetailError("Mã đơn hàng chưa được cung cấp ở dạng chính xác. Không thể mở chi tiết đơn này.");
      return;
    }
    visibleOrderId.current = id;
    setSelectedOrder(null);
    setSelectedStatus("");
    setUpdateError(null);
    setMessage("");
    void loadDetail(id);
  };

  const closeDetail = () => {
    if (statusSaving.current) return;
    visibleOrderId.current = null;
    detailRequest.current?.abort();
    setDetailLoading(false);
    setSelectedOrder(null);
    setDetailError("");
    setUpdateError(null);
  };

  const handleUpdateStatus = async () => {
    if (
      !selectedOrder ||
      !selectedOrderId ||
      !selectedStatus ||
      !nextStatuses.includes(selectedStatus) ||
      statusSaving.current ||
      detailLoading ||
      Boolean(detailError) ||
      selectedStatusBlocked ||
      updateError?.status === 409 ||
      shipments.cancelUncertain ||
      isShipmentBusy(selectedOrderId)
    ) {
      return;
    }
    const statsBeforeSave = loadedStats;
    statusSaving.current = true;
    setSaving(true);
    setUpdateError(null);
    setMessage("");
    let saved: OrderStatusChange;
    try {
      saved = await updateOrderStatus(selectedOrderId, selectedStatus, selectedOrder.trang_thai);
      if (orderIdentifier(saved.ma_dh) !== selectedOrderId) throw new Error("Mã đơn trong phản hồi cập nhật không khớp.");
    } catch (error) {
      setUpdateError(getOrderApiError(error, "Không thể cập nhật trạng thái đơn hàng."));
      return;
    } finally {
      statusSaving.current = false;
      setSaving(false);
    }

    if (visibleOrderId.current !== selectedOrderId) return;
    listRequest.current?.abort();
    setSelectedOrder({
      ...selectedOrder,
      trang_thai: saved.trang_thai,
      trang_thai_tiep_theo: saved.trang_thai_tiep_theo,
    });
    setSelectedStatus("");
    setOrders((rows) => rows.flatMap((order) => {
      if (orderIdentifier(order.ma_dh) !== selectedOrderId) return [order];
      return status === "ALL" || status === saved.trang_thai ? [{ ...order, trang_thai: saved.trang_thai }] : [];
    }));
    if (statsBeforeSave && saved.trang_thai !== saved.trang_thai_truoc) {
      const previous = statByStatus[saved.trang_thai_truoc];
      const next = statByStatus[saved.trang_thai];
      setStats({
        ...statsBeforeSave,
        [previous]: Math.max(0, Number(statsBeforeSave[previous]) - 1),
        [next]: Number(statsBeforeSave[next]) + 1,
      });
    }
    if (saved.trang_thai === "CANCELLED") {
      setMessage(saved.trang_thai_truoc === "CANCELLED"
        ? "Đơn hàng đã được hủy."
        : "Đã hủy đơn hàng và hoàn tồn kho cùng lượt khuyến mãi đã dùng.");
      notifyFlashSaleChanged();
    } else {
      setMessage("Cập nhật trạng thái đơn hàng thành công.");
    }

    void loadDetail(selectedOrderId);
    shipments.reload();
    void loadData();
  };

  return (
    <div className="orders-page">
      <div className="orders-header">
        <div>
          <h1>Quản lý đơn hàng</h1>
          <p>Theo dõi đơn hàng và xử lý trạng thái đặt hàng.</p>
        </div>

        <button
          type="button"
          className="orders-refresh"
          onClick={loadData}
          disabled={loading || saving}
        >
          <RefreshCw size={17} />
          Làm mới
        </button>
      </div>

      <div className="orders-stats">
        <div className="orders-stat-card">
          <div className="orders-stat-icon total">
            <ShoppingBag size={22} />
          </div>
          <div>
            <span>Tổng đơn hàng</span>
            <strong>{stats.tong_don || 0}</strong>
          </div>
        </div>

        <div className="orders-stat-card">
          <div className="orders-stat-icon pending">
            <Clock size={22} />
          </div>
          <div>
            <span>{orderStatusLabels.PENDING}</span>
            <strong>{stats.cho_xac_nhan || 0}</strong>
          </div>
        </div>

        <div className="orders-stat-card">
          <div className="orders-stat-icon confirmed">
            <CheckCircle size={22} />
          </div>
          <div>
            <span>{orderStatusLabels.CONFIRMED}</span>
            <strong>{stats.da_xac_nhan || 0}</strong>
          </div>
        </div>

        <div className="orders-stat-card">
          <div className="orders-stat-icon packing">
            <Package size={22} />
          </div>
          <div>
            <span>{orderStatusLabels.PACKING}</span>
            <strong>{stats.dang_dong_goi || 0}</strong>
          </div>
        </div>
        
        <div className="orders-stat-card">
          <div className="orders-stat-icon shipping">
            <Truck size={22} />
          </div>
          <div>
            <span>{orderStatusLabels.SHIPPING}</span>
            <strong>{stats.dang_giao || 0}</strong>
          </div>
        </div>

        <div className="orders-stat-card">
          <div className="orders-stat-icon completed">
            <CheckCircle size={22} />
          </div>
          <div>
            <span>{orderStatusLabels.COMPLETED}</span>
            <strong>{stats.hoan_thanh || 0}</strong>
          </div>
        </div>

        <div className="orders-stat-card">
          <div className="orders-stat-icon cancelled">
            <XCircle size={22} />
          </div>
          <div>
            <span>{orderStatusLabels.CANCELLED}</span>
            <strong>{stats.da_huy || 0}</strong>
          </div>
        </div>
      </div>

      <div className="orders-toolbar">
        <div className="orders-search">
          <Search size={18} />
          <input
            type="text"
            placeholder="Tìm mã đơn, tên hoặc số điện thoại..."
            value={keyword}
            disabled={saving || detailLoading || Boolean(selectedOrder)}
            onChange={(event) => {
              setLoading(true);
              setOrders([]);
              setKeyword(event.target.value);
            }}
          />
        </div>

        <select
          value={status}
          aria-label="Lọc theo trạng thái đơn hàng"
          disabled={saving || detailLoading || Boolean(selectedOrder)}
          onChange={(event) => {
            setLoading(true);
            setOrders([]);
            setStatus(event.target.value as StatusFilter);
          }}
        >
          <option value="ALL">Tất cả trạng thái</option>
          {Object.entries(orderStatusLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
      </div>

      {loadError && <div className="orders-alert warning" role="alert">{loadError}</div>}
      {!selectedOrder && detailError && <div className="orders-alert warning" role="alert">{detailError}</div>}
      {!selectedOrder && message && <div className="orders-alert success" role="status">{message}</div>}

      <div className="orders-table-wrapper">
        <table className="orders-table">
          <thead>
            <tr>
              <th>Mã đơn</th>
              <th>Khách hàng</th>
              <th>Ngày đặt</th>
              <th>Số loại SP</th>
              <th>Tổng tiền</th>
              <th>Thanh toán</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="orders-empty">
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : orders.length === 0 ? (
              <tr>
                <td colSpan={8} className="orders-empty">
                  Không tìm thấy đơn hàng nào.
                </td>
              </tr>
            ) : (
              orders.map((order) => (
                <tr key={order.ma_dh}>
                  <td className="order-code">
                    #DH{order.ma_dh}
                  </td>

                  <td>
                    <strong>{order.ho_ten}</strong>
                    <small>{order.so_dien_thoai || "Chưa có SĐT"}</small>
                  </td>

                  <td>{formatDate(order.ngay_dat)}</td>

                  <td>{order.so_loai_san_pham}</td>

                  <td className="order-total">
                    {formatCurrency(order.tong_tien)}
                  </td>

                  <td>
                    <span className="order-payment">
                      {order.phuong_thuc
                        ? paymentLabels[order.phuong_thuc]
                        : "Chưa có"}
                    </span>
                  </td>

                  <td>
                    <span
                      className={`order-status ${order.trang_thai.toLowerCase()}`}
                    >
                      {getOrderStatusLabel(order.trang_thai)}
                    </span>
                  </td>

                  <td>
                    <button
                      type="button"
                      className="orders-view-button"
                      onClick={() => handleViewDetail(order.ma_dh)}
                      disabled={saving || detailLoading || Boolean(selectedOrder)}
                    >
                      <Eye size={16} />
                      Chi tiết
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="orders-footer">
        Hiển thị {orders.length} đơn hàng
      </div>

      {detailLoading && !selectedOrder && (
        <div className="orders-modal-overlay">
          <div className="orders-modal-loading">
            Đang tải chi tiết đơn hàng...
          </div>
        </div>
      )}

      {selectedOrder && (
        <div
          className="orders-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeDetail();
            }
          }}
        >
          <div className="orders-modal" role="dialog" aria-modal="true" aria-labelledby="admin-order-title">
            <div className="orders-modal-header">
              <div>
                <h2 id="admin-order-title">Chi tiết đơn hàng #DH{selectedOrder.ma_dh}</h2>
                <p>{formatDate(selectedOrder.ngay_dat)}</p>
              </div>

              <button
                type="button"
                className="orders-close"
                onClick={closeDetail}
                disabled={saving}
                aria-label="Đóng chi tiết đơn hàng"
              >
                <X size={20} />
              </button>
            </div>

            <div className="orders-modal-body">
              <section className="orders-detail-section">
                <h3>Thông tin khách hàng</h3>
                <p><strong>Người đặt:</strong> {selectedOrder.ho_ten}</p>
                <p>
                  <strong>Số điện thoại:</strong>{" "}
                  {selectedOrder.so_dien_thoai || "Chưa có"}
                </p>
              </section>

              <section className="orders-detail-section">
                <h3>Thông tin nhận hàng</h3>
                <OrderShippingInfo order={selectedOrder} />
              </section>

              {selectedOrderId && <OrderShipmentPanel key={selectedOrderId} order={selectedOrder}
                orderId={selectedOrderId} state={shipments} orderBusy={saving || detailLoading || Boolean(detailError)} />}

              <section className="orders-detail-section">
                <h3>Sản phẩm trong đơn</h3>

                <div className="orders-detail-table-wrapper">
                  <table className="orders-detail-table">
                    <thead>
                      <tr>
                        <th>Sản phẩm</th>
                        <th>SKU</th>
                        <th>Đơn giá</th>
                        <th>SL</th>
                        <th>Thành tiền</th>
                      </tr>
                    </thead>

                    <tbody>
                      {selectedOrder.chi_tiet.map((item) => (
                        <tr
                          key={`${item.ma_bien_the}-${item.sku}`}
                        >
                          <td>
                            <strong>{item.ten_san_pham}</strong>
                            <small>
                              {item.ten_mau} / {item.ten_size}
                            </small>
                          </td>
                          <td>{item.sku}</td>
                          <td>{formatCurrency(item.don_gia)}</td>
                          <td>{item.so_luong}</td>
                          <td>{formatCurrency(item.thanh_tien)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="orders-detail-section orders-money">
                <p>
                  <span>Tạm tính</span>
                  <strong>{formatCurrency(selectedOrder.tam_tinh)}</strong>
                </p>
                <p>
                  <span>Giảm giá</span>
                  <strong>- {formatCurrency(selectedOrder.tien_giam)}</strong>
                </p>
                <p>
                  <span>Phí vận chuyển</span>
                  <strong>
                    {formatCurrency(selectedOrder.phi_van_chuyen)}
                  </strong>
                </p>
                <p className="orders-grand-total">
                  <span>Tổng tiền</span>
                  <strong>{formatCurrency(selectedOrder.tong_tien)}</strong>
                </p>
              </section>

              <section className="orders-detail-section">
                <h3>Thanh toán</h3>
                <p>
                  <strong>Phương thức:</strong>{" "}
                  {selectedOrder.phuong_thuc
                    ? paymentLabels[selectedOrder.phuong_thuc]
                    : "Chưa có thông tin"}
                </p>
                <p>
                  <strong>Trạng thái:</strong>{" "}
                  {getOrderPaymentStatusLabel(selectedOrder) ?? "Chưa có thông tin"}
                </p>
                {selectedOrder.phuong_thuc === "BANKING" && (
                  <>
                    {selectedOrder.banking?.expires_at && (
                      <p><strong>Hạn thanh toán</strong> {formatDate(selectedOrder.banking.expires_at)}</p>
                    )}
                    {!selectedOrder.banking?.verified && <p>Thanh toán chuyển khoản chưa được xác minh.</p>}
                    {selectedOrder.banking?.has_review && <p>Có giao dịch cần đối soát.</p>}
                    <Link to="/admin/sepay">Mở đối soát SePay</Link>
                    <p>
                      <button type="button" className="orders-refresh"
                        disabled={!selectedOrderId || detailLoading || saving || Boolean(shipments.busy)}
                        onClick={() => selectedOrderId && void loadDetail(selectedOrderId)}>
                        Làm mới thanh toán
                      </button>
                    </p>
                  </>
                )}
                {selectedOrder.ma_giao_dich && (
                  <p>
                    <strong>Mã giao dịch:</strong>{" "}
                    {selectedOrder.ma_giao_dich}
                  </p>
                )}
              </section>

              {selectedOrder.ghi_chu && (
                <section className="orders-detail-section">
                  <h3>Ghi chú</h3>
                  <p>{selectedOrder.ghi_chu}</p>
                </section>
              )}

              <section className="orders-detail-section">
                <h3>Cập nhật trạng thái đơn hàng</h3>
                <p>Trạng thái hiện tại <strong>{getOrderStatusLabel(selectedOrder.trang_thai)}</strong></p>
                {message && <div className="orders-alert success" role="status">{message}</div>}
                {updateError && <div className="orders-alert error" role="alert">{updateError.message}</div>}
                {(detailError || (message && loadError) || updateError?.status === 409) && (
                  <div className="orders-alert warning">
                    {detailError && <div role="alert">{detailError}</div>}
                    {message && loadError && <div role="alert">{loadError}</div>}
                    <button type="button" className="orders-refresh" disabled={detailLoading || loading || saving} onClick={() => {
                      if (selectedOrderId) void loadDetail(selectedOrderId);
                      shipments.reload();
                      void loadData();
                    }}>Thử làm mới dữ liệu</button>
                  </div>
                )}

                <div className="orders-status-update">
                  {nextStatuses.length > 0 ? (
                    <select
                      aria-label="Chọn trạng thái tiếp theo"
                      value={selectedStatus}
                      disabled={
                        saving ||
                        detailLoading ||
                        Boolean(detailError) ||
                        Boolean(shipments.busy) ||
                        shipments.cancelUncertain ||
                        updateError?.status === 409
                      }
                      onChange={(event) => setSelectedStatus(event.target.value as OrderStatus | "")}
                    >
                      <option value="" disabled>Chọn trạng thái tiếp theo</option>
                      {blockedStatuses.map(({ value, reason }) => (
                        <option key={value} value={value} disabled={Boolean(reason)}>{getOrderStatusLabel(value)}</option>
                      ))}
                    </select>
                  ) : (
                    <p>{selectedOrder.trang_thai === "COMPLETED" || selectedOrder.trang_thai === "CANCELLED"
                      ? "Đơn hàng đã ở trạng thái cuối."
                      : "Không có bước cập nhật trạng thái."}</p>
                  )}

                  <button
                    type="button"
                    className="orders-update-button"
                    onClick={handleUpdateStatus}
                    disabled={
                      saving ||
                      detailLoading ||
                      Boolean(detailError) ||
                      Boolean(shipments.busy) ||
                      shipments.cancelUncertain ||
                      !selectedStatus ||
                      !nextStatuses.includes(selectedStatus) ||
                      selectedStatusBlocked ||
                      updateError?.status === 409
                    }
                  >
                    <Save size={16} />
                    {saving ? "Đang lưu..." : "Cập nhật"}
                  </button>
                </div>
                {blockedStatuses.filter(({ reason }) => reason).map(({ value, reason }) => (
                  <p key={value}><strong>{getOrderStatusLabel(value)}</strong> · {reason}</p>
                ))}
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminOrders;

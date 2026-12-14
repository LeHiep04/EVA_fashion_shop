/**
 * [File]: AdminOrders.tsx
 * [Khu vực]: Admin Page
 * [Mô tả]: Trang quản lý đơn hàng: duyệt 7 trạng thái, tạo vận đơn GHN và xác nhận hoàn tiền REFUNDED
 * [Hàm / Thành phần chính]: formatCurrency, formatDate, AdminOrders, loadData, timer, handleViewDetail, detail, handleUpdateStatus
 */

import { useCallback, useEffect, useState } from "react";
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
  updateOrderStatus,
  refundOrder,
} from "../../services/orderService";

import type {
  Order,
  OrderDetail,
  OrderStats,
  OrderStatus,
} from "../../types/order";

import "../styles/orders.css";

type StatusFilter = "ALL" | OrderStatus;

const emptyStats: OrderStats = {
  tong_don: 0,
  cho_xac_nhan: 0,
  da_xac_nhan: 0,
  dang_dong_goi: 0,
  cho_lay_hang: 0,
  dang_giao: 0,
  hoan_thanh: 0,
  da_huy: 0,
};

const statusLabels: Record<OrderStatus, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  PACKING: "Đang đóng gói",
  READY_TO_SHIP: "Chờ ĐVVC lấy hàng",
  SHIPPING: "Đang giao hàng",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
};

const nextStatusMap: Partial<Record<OrderStatus, OrderStatus>> = {
  PENDING: "CONFIRMED",
  CONFIRMED: "PACKING",
  PACKING: "READY_TO_SHIP",
  READY_TO_SHIP: "SHIPPING",
  SHIPPING: "COMPLETED",
};

const allowedNextStatuses: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["PENDING", "CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CONFIRMED", "PACKING", "CANCELLED"],
  PACKING: ["PACKING", "READY_TO_SHIP", "SHIPPING", "CANCELLED"],
  READY_TO_SHIP: ["READY_TO_SHIP", "SHIPPING", "CANCELLED"],
  SHIPPING: ["SHIPPING", "COMPLETED"],
  COMPLETED: ["COMPLETED"],
  CANCELLED: ["CANCELLED"],
};

const paymentLabels: Record<string, string> = {
  COD: "Thanh toán khi nhận hàng (COD)",
  BANKING: "Chuyển khoản VietQR (SePay)",
  MOMO: "Ví MoMo",
  VNPAY: "VNPay",
};

const paymentStatusLabels: Record<string, string> = {
  PENDING: "Chờ thanh toán",
  PAID: "Đã thanh toán",
  FAILED: "Thanh toán thất bại",
  REFUNDED: "Đã hoàn tiền",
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
  const [stats, setStats] = useState<OrderStats>(emptyStats);
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");

  const [selectedOrder, setSelectedOrder] =
    useState<OrderDetail | null>(null);

  const [selectedStatus, setSelectedStatus] =
    useState<OrderStatus>("PENDING");

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const [orderData, statsData] = await Promise.all([
       getOrders({
          keyword,
          status,
        }),
        getOrderStats(),
      ]);

      setOrders(orderData);
      setStats(statsData);
    } catch (err) {
      console.error(err);
      setError("Không thể tải danh sách đơn hàng.");
    } finally {
      setLoading(false);
    }
  }, [keyword, status]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 300);

    return () => clearTimeout(timer);
  }, [loadData]);

  const handleViewDetail = async (id: number) => {
    try {
      setDetailLoading(true);
      setError("");
      setSelectedOrder(null);

      const detail = await getOrderById(id);

      setSelectedOrder(detail);
      setSelectedStatus(detail.trang_thai);
    } catch (err) {
      console.error(err);
      setError("Không thể tải chi tiết đơn hàng.");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleUpdateStatus = async (overrideStatus?: OrderStatus) => {
    if (!selectedOrder) return;
    const targetStatus = overrideStatus ?? selectedStatus;

    if (selectedOrder.trang_thai === targetStatus) {
      setMessage("Trạng thái đơn hàng chưa thay đổi.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setMessage("");

      await updateOrderStatus(selectedOrder.ma_dh, targetStatus);

      setMessage(
        `Đã chuyển đơn #DH${selectedOrder.ma_dh} sang "${statusLabels[targetStatus]}".`
      );

      const updatedDetail = await getOrderById(selectedOrder.ma_dh);

      setSelectedOrder(updatedDetail);
      setSelectedStatus(updatedDetail.trang_thai);

      await loadData();
    } catch (err) {
      console.error(err);
      setError(
        err instanceof Error
          ? err.message
          : "Cập nhật trạng thái đơn hàng thất bại."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRefundOrder = async () => {
    if (!selectedOrder) return;
    const confirmed = window.confirm(
      `Xác nhận bạn đã chuyển khoản hoàn tiền cho đơn #DH${selectedOrder.ma_dh}?`
    );
    if (!confirmed) return;

    try {
      setSaving(true);
      setError("");
      setMessage("");

      const res = await refundOrder(selectedOrder.ma_dh);
      setMessage(
        res.message || `Đã xác nhận hoàn tiền cho đơn #DH${selectedOrder.ma_dh}.`
      );

      const updatedDetail = await getOrderById(selectedOrder.ma_dh);
      setSelectedOrder(updatedDetail);
      setSelectedStatus(updatedDetail.trang_thai);

      await loadData();
    } catch (err) {
      console.error(err);
      setError(
        err instanceof Error
          ? err.message
          : "Không thể xác nhận hoàn tiền đơn hàng."
      );
    } finally {
      setSaving(false);
    }
  };

  const getStatusClass = (value: OrderStatus) => {
    const classes: Record<OrderStatus, string> = {
      PENDING: "pending",
      CONFIRMED: "confirmed",
      PACKING: "packing",
      READY_TO_SHIP: "ready-to-ship",
      SHIPPING: "shipping",
      COMPLETED: "completed",
      CANCELLED: "cancelled",
    };

    return classes[value];
  };

  const getStatusLabel = (value: OrderStatus) =>
    statusLabels[value] || value;

  return (
    <div className="orders-page">
      <div className="orders-header">
        <div>
          <h1>Quản lý đơn hàng</h1>
          <p>Theo dõi đơn hàng và xử lý trạng thái đặt hàng.</p>
        </div>

        <button
          className="orders-refresh"
          onClick={loadData}
          disabled={loading}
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
            <span>Chờ xác nhận</span>
            <strong>{stats.cho_xac_nhan || 0}</strong>
          </div>
        </div>

        <div className="orders-stat-card">
          <div className="orders-stat-icon packing">
            <Package size={22} />
          </div>
          <div>
            <span>Đang đóng gói</span>
            <strong>{stats.dang_dong_goi || 0}</strong>
          </div>
        </div>
        
        <div className="orders-stat-card">
          <div className="orders-stat-icon shipping">
            <Truck size={22} />
          </div>
          <div>
            <span>Đang giao</span>
            <strong>{stats.dang_giao || 0}</strong>
          </div>
        </div>

        <div className="orders-stat-card">
          <div className="orders-stat-icon completed">
            <CheckCircle size={22} />
          </div>
          <div>
            <span>Hoàn thành</span>
            <strong>{stats.hoan_thanh || 0}</strong>
          </div>
        </div>

        <div className="orders-stat-card">
          <div className="orders-stat-icon cancelled">
            <XCircle size={22} />
          </div>
          <div>
            <span>Đã hủy</span>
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
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>

        <select
          value={status}
          onChange={(event) =>
            setStatus(event.target.value as StatusFilter)
          }
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="PENDING">Chờ xác nhận</option>
          <option value="CONFIRMED">Đã xác nhận</option>
          <option value="PACKING">Đang đóng gói</option>
          <option value="READY_TO_SHIP">Chờ ĐVVC lấy hàng</option>
          <option value="SHIPPING">Đang giao hàng</option>
          <option value="COMPLETED">Hoàn thành</option>
          <option value="CANCELLED">Đã hủy</option>
        </select>
      </div>

      {error && <div className="orders-alert error">{error}</div>}
      {message && <div className="orders-alert success">{message}</div>}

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
                    {order.ma_van_don && (
                      <span
                        style={{
                          display: "block",
                          fontSize: "11px",
                          color: "#c2410c",
                          background: "#fff7ed",
                          padding: "1px 5px",
                          borderRadius: "3px",
                          marginTop: "3px",
                          fontWeight: 600,
                        }}
                      >
                        GHN: {order.ma_van_don}
                      </span>
                    )}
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
                      className={`order-status ${getStatusClass(
                        order.trang_thai
                      )}`}
                    >
                      {getStatusLabel(order.trang_thai)}
                    </span>
                  </td>

                  <td>
                    <button
                      className="orders-view-button"
                      onClick={() => handleViewDetail(order.ma_dh)}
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

      {detailLoading && (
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
              setSelectedOrder(null);
            }
          }}
        >
          <div className="orders-modal">
            <div className="orders-modal-header">
              <div>
                <h2>Chi tiết đơn hàng #DH{selectedOrder.ma_dh}</h2>
                <p>{formatDate(selectedOrder.ngay_dat)}</p>
              </div>

              <button
                className="orders-close"
                onClick={() => setSelectedOrder(null)}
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
                <p>
                  <strong>Người nhận:</strong>{" "}
                  {selectedOrder.nguoi_nhan || "Chưa có"}
                </p>
                <p>
                  <strong>Số điện thoại:</strong>{" "}
                  {selectedOrder.sdt_nguoi_nhan || "Chưa có"}
                </p>
                <p>
                  <strong>Địa chỉ:</strong>{" "}
                  {[
                    selectedOrder.dia_chi_chi_tiet,
                    selectedOrder.phuong_xa,
                    selectedOrder.quan_huyen,
                    selectedOrder.tinh_thanh,
                  ]
                    .filter(Boolean)
                    .join(", ") || "Chưa có địa chỉ"}
                </p>
              </section>

              <section
                className="orders-detail-section"
                style={{
                  background: "#fff7ed",
                  padding: "14px",
                  borderRadius: "8px",
                  border: "1px solid #fed7aa",
                }}
              >
                <h3
                  style={{
                    color: "#c2410c",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    margin: "0 0 10px 0",
                  }}
                >
                  <Truck size={18} /> Vận chuyển Giao Hàng Nhanh (GHN Dev)
                </h3>
                <p>
                  <strong>Mã vận đơn:</strong>{" "}
                  {selectedOrder.ma_van_don ? (
                    <strong style={{ color: "#ea580c" }}>
                      {selectedOrder.ma_van_don}
                    </strong>
                  ) : (
                    <span style={{ color: "#888" }}>
                      Chưa tạo (Sẽ tự động tạo khi duyệt đơn)
                    </span>
                  )}
                </p>
                {selectedOrder.ghn_tracking && (
                  <p>
                    <strong>Trạng thái GHN:</strong>{" "}
                    <span style={{ color: "#047857", fontWeight: 600 }}>
                      {selectedOrder.ghn_tracking.status_name}
                    </span>
                  </p>
                )}
                <p>
                  <strong>Dự kiến giao:</strong>{" "}
                  {selectedOrder.ngay_giao_du_kien
                    ? formatDate(selectedOrder.ngay_giao_du_kien)
                    : "Chưa có"}
                </p>
              </section>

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
                  {selectedOrder.trang_thai_thanh_toan
                    ? paymentStatusLabels[
                        selectedOrder.trang_thai_thanh_toan
                      ]
                    : "Chưa có thông tin"}
                </p>
                {selectedOrder.ma_giao_dich && (
                  <p>
                    <strong>Mã giao dịch:</strong>{" "}
                    {selectedOrder.ma_giao_dich}
                  </p>
                )}
                {selectedOrder.trang_thai === "CANCELLED" &&
                  selectedOrder.trang_thai_thanh_toan === "PAID" && (
                    <div style={{ marginTop: "12px" }}>
                      <button
                        type="button"
                        className="orders-update-button"
                        onClick={handleRefundOrder}
                        disabled={saving}
                        style={{ backgroundColor: "#0f766e", color: "#fff" }}
                      >
                        <CheckCircle size={16} />
                        {saving ? "Đang xử lý..." : "Xác nhận đã hoàn tiền"}
                      </button>
                    </div>
                  )}
              </section>

              {selectedOrder.ghi_chu && (
                <section className="orders-detail-section">
                  <h3>Ghi chú</h3>
                  <p>{selectedOrder.ghi_chu}</p>
                </section>
              )}

              <section className="orders-detail-section">
                <h3>Cập nhật trạng thái vận chuyển & đơn hàng</h3>
                <p style={{ fontSize: "13px", color: "#666", marginBottom: "10px" }}>
                  Quy trình chuẩn: <strong>Chờ xác nhận → Đã xác nhận → Đang đóng gói → Chờ ĐVVC lấy hàng → Đang giao hàng → Hoàn thành</strong>
                </p>

                <div className="orders-status-update">
                  <select
                    value={selectedStatus}
                    onChange={(event) =>
                      setSelectedStatus(
                        event.target.value as OrderStatus
                      )
                    }
                  >
                    {(allowedNextStatuses[selectedOrder.trang_thai] || [selectedOrder.trang_thai]).map(
                      (value) => (
                        <option key={value} value={value}>
                          {statusLabels[value]}
                        </option>
                      )
                    )}
                  </select>

                  <button
                    type="button"
                    className="orders-update-button"
                    onClick={() => handleUpdateStatus()}
                    disabled={
                      saving ||
                      selectedStatus === selectedOrder.trang_thai
                    }
                  >
                    <Save size={16} />
                    {saving ? "Đang lưu..." : "Cập nhật"}
                  </button>

                  {nextStatusMap[selectedOrder.trang_thai] && (
                    <button
                      type="button"
                      className="orders-next-step-button"
                      onClick={() =>
                        handleUpdateStatus(
                          nextStatusMap[selectedOrder.trang_thai]
                        )
                      }
                      disabled={saving}
                    >
                      Chuyển sang: {statusLabels[nextStatusMap[selectedOrder.trang_thai]!]}
                    </button>
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminOrders;

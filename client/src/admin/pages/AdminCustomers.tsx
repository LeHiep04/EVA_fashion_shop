/**
 * [File]: AdminCustomers.tsx
 * [Khu vực]: Admin Page
 * [Mô tả]: Trang quản lý danh sách khách hàng, xem sổ địa chỉ và lịch sử mua hàng
 * [Hàm / Thành phần chính]: formatCurrency, formatDate, AdminCustomers, loadData, fetchData, handleViewDetail, data
 */

import { useCallback, useEffect, useState } from "react";
import {
  Search,
  RefreshCw,
  Users,
  ShoppingBag,
  Eye,
  X,
  MapPin,
  Phone,
  CalendarDays,
} from "lucide-react";

import customerService from "../../services/customerService";
import type {
  Customer,
  CustomerDetail,
  CustomerStats,
} from "../../types/customer";

import "../styles/customers.css";

const formatCurrency = (value: number | string) => {
  return Number(value || 0).toLocaleString("vi-VN") + "đ";
};

const formatDate = (value: string | null) => {
  if (!value) return "Chưa cập nhật";

  return new Date(value).toLocaleDateString("vi-VN");
};

const statusLabels: Record<string, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  PACKING: "Đang đóng gói",
  SHIPPING: "Đang giao",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
};

const AdminCustomers = () => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [stats, setStats] = useState<CustomerStats>({
    tong_khach_hang: 0,
  });

  const [keyword, setKeyword] = useState("");
  const [selectedCustomer, setSelectedCustomer] =
    useState<CustomerDetail | null>(null);

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const [customerData, statsData] = await Promise.all([
        customerService.getCustomers(keyword.trim()),
        customerService.getCustomerStats(),
      ]);

      setCustomers(customerData);
      setStats(statsData);
    } catch (error) {
      console.error("Lỗi tải dữ liệu khách hàng:", error);
      alert("Không thể tải danh sách khách hàng.");
    } finally {
      setLoading(false);
    }
  }, [keyword]);

  useEffect(() => {
    const fetchData = async () => {
        await loadData();
    };

    void fetchData();
    }, [loadData]);

  const handleViewDetail = async (id: number) => {
    try {
      setDetailLoading(true);
      setSelectedCustomer(null);

      const data = await customerService.getCustomerById(id);
      setSelectedCustomer(data);
    } catch (error) {
      console.error("Lỗi tải chi tiết khách hàng:", error);
      alert("Không thể tải thông tin khách hàng.");
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="customers-page">
      <div className="customers-heading">
        <div>
          <h1>Quản lý khách hàng</h1>
          <p>Theo dõi thông tin và lịch sử mua hàng của khách hàng</p>
        </div>

        <button
          className="customer-refresh-btn"
          onClick={loadData}
          disabled={loading}
        >
          <RefreshCw size={17} />
          Làm mới
        </button>
      </div>

      <div className="customer-stats">
        <div className="customer-stat-card">
          <div className="customer-stat-icon blue">
            <Users size={23} />
          </div>
          <div>
            <span>Tổng khách hàng</span>
            <h2>{stats.tong_khach_hang}</h2>
          </div>
        </div>

        <div className="customer-stat-card">
          <div className="customer-stat-icon green">
            <ShoppingBag size={23} />
          </div>
          <div>
            <span>Khách hàng có đơn hàng</span>
            <h2>
              {customers.filter((customer) => customer.tong_don > 0).length}
            </h2>
          </div>
        </div>
      </div>

      <div className="customer-toolbar">
        <div className="customer-search">
          <Search size={19} />
          <input
            type="text"
            placeholder="Tìm theo tên hoặc số điện thoại..."
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>

        <span className="customer-result-count">
          {customers.length} khách hàng
        </span>
      </div>

      <div className="customer-table-wrapper">
        <table className="customer-table">
          <thead>
            <tr>
              <th>Mã khách hàng</th>
              <th>Họ và tên</th>
              <th>Số điện thoại</th>
              <th>Giới tính</th>
              <th>Ngày sinh</th>
              <th>Số đơn hàng</th>
              <th>Thao tác</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="customer-empty">
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : customers.length === 0 ? (
              <tr>
                <td colSpan={7} className="customer-empty">
                  Không tìm thấy khách hàng
                </td>
              </tr>
            ) : (
              customers.map((customer) => (
                <tr key={customer.ma_kh}>
                  <td>KH{customer.ma_kh}</td>
                  <td className="customer-name">{customer.ho_ten}</td>
                  <td>{customer.so_dien_thoai || "Chưa cập nhật"}</td>
                  <td>{customer.gioi_tinh || "—"}</td>
                  <td>{formatDate(customer.ngay_sinh)}</td>
                  <td>
                    <span className="customer-order-count">
                      {customer.tong_don}
                    </span>
                  </td>
                  <td>
                    <button
                      className="customer-view-btn"
                      onClick={() => handleViewDetail(customer.ma_kh)}
                      title="Xem chi tiết"
                    >
                      <Eye size={17} />
                      Chi tiết
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {detailLoading && (
        <div className="customer-modal-overlay">
          <div className="customer-modal-loading">
            Đang tải thông tin khách hàng...
          </div>
        </div>
      )}

      {selectedCustomer && (
        <div
          className="customer-modal-overlay"
          onClick={() => setSelectedCustomer(null)}
        >
          <div
            className="customer-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="customer-modal-header">
              <div>
                <h2>Chi tiết khách hàng</h2>
                <p>KH{selectedCustomer.ma_kh}</p>
              </div>

              <button
                className="customer-close-btn"
                onClick={() => setSelectedCustomer(null)}
              >
                <X size={21} />
              </button>
            </div>

            <div className="customer-modal-body">
              <section className="customer-detail-section">
                <h3>Thông tin cá nhân</h3>

                <div className="customer-detail-grid">
                  <div>
                    <span>Họ và tên</span>
                    <strong>{selectedCustomer.ho_ten}</strong>
                  </div>

                  <div>
                    <span>Số điện thoại</span>
                    <strong>
                      {selectedCustomer.so_dien_thoai || "Chưa cập nhật"}
                    </strong>
                  </div>

                  <div>
                    <span>Giới tính</span>
                    <strong>{selectedCustomer.gioi_tinh || "Chưa cập nhật"}</strong>
                  </div>

                  <div>
                    <span>Ngày sinh</span>
                    <strong>{formatDate(selectedCustomer.ngay_sinh)}</strong>
                  </div>
                </div>
              </section>

              <section className="customer-detail-section">
                <h3>
                  <MapPin size={18} />
                  Địa chỉ nhận hàng
                </h3>

                {selectedCustomer.dia_chi.length === 0 ? (
                  <p className="customer-no-data">
                    Khách hàng chưa có địa chỉ.
                  </p>
                ) : (
                  selectedCustomer.dia_chi.map((address) => (
                    <div
                      className="customer-address-item"
                      key={address.ma_dia_chi}
                    >
                      <strong>{address.nguoi_nhan}</strong>
                      {Boolean(address.mac_dinh) && (
                        <span className="customer-default-address">
                          Mặc định
                        </span>
                      )}

                      <p>
                        <Phone size={14} />
                        {address.so_dien_thoai}
                      </p>

                      <p>
                        {address.dia_chi_chi_tiet}, {address.phuong_xa},{" "}
                        {address.quan_huyen}, {address.tinh_thanh}
                      </p>
                    </div>
                  ))
                )}
              </section>

              <section className="customer-detail-section">
                <h3>
                  <ShoppingBag size={18} />
                  Lịch sử đơn hàng ({selectedCustomer.don_hang.length})
                </h3>

                {selectedCustomer.don_hang.length === 0 ? (
                  <p className="customer-no-data">
                    Khách hàng chưa có đơn hàng.
                  </p>
                ) : (
                  <div className="customer-order-list">
                    {selectedCustomer.don_hang.map((order) => (
                      <div
                        className="customer-order-item"
                        key={order.ma_dh}
                      >
                        <div>
                          <strong>Đơn hàng #{order.ma_dh}</strong>
                          <span>
                            <CalendarDays size={13} />
                            {formatDate(order.ngay_dat)}
                          </span>
                        </div>

                        <div className="customer-order-right">
                          <strong>{formatCurrency(order.tong_tien)}</strong>
                          <span
                            className={`customer-order-status ${order.trang_thai.toLowerCase()}`}
                          >
                            {statusLabels[order.trang_thai] ||
                              order.trang_thai}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminCustomers;

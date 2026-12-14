/**
 * [File]: AdminDashboard.tsx
 * [Khu vực]: Admin Page
 * [Mô tả]: Trang tổng quan Admin: 4 thẻ KPI, biểu đồ doanh thu 6 tháng, top sản phẩm & đơn mới nhất
 * [Hàm / Thành phần chính]: AdminDashboard, getStatusBadge, maxVal, heightPct
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Package,
  ShoppingBag,
  Users,
  Wallet,
  ArrowUpRight,
  TrendingUp,
  Sparkles,
} from "lucide-react";
import StatCard from "../components/StatCard";
import { getDashboardStats, type DashboardStats } from "../../services/dashboardService";
import { formatPrice } from "../../services/productService";

function AdminDashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;
    getDashboardStats()
      .then((data) => {
        if (isMounted) {
          setStats(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err instanceof Error ? err.message : "Lỗi tải thống kê.");
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return <span style={{ padding: "4px 8px", background: "#d1fae5", color: "#065f46", borderRadius: "6px", fontSize: "12px", fontWeight: 600 }}>Hoàn thành</span>;
      case "SHIPPING":
        return <span style={{ padding: "4px 8px", background: "#dbeafe", color: "#1e40af", borderRadius: "6px", fontSize: "12px", fontWeight: 600 }}>Đang giao</span>;
      case "PACKING":
        return <span style={{ padding: "4px 8px", background: "#fef3c7", color: "#92400e", borderRadius: "6px", fontSize: "12px", fontWeight: 600 }}>Đang đóng gói</span>;
      case "CONFIRMED":
        return <span style={{ padding: "4px 8px", background: "#e0e7ff", color: "#3730a3", borderRadius: "6px", fontSize: "12px", fontWeight: 600 }}>Đã xác nhận</span>;
      case "CANCELLED":
        return <span style={{ padding: "4px 8px", background: "#fee2e2", color: "#991b1b", borderRadius: "6px", fontSize: "12px", fontWeight: 600 }}>Đã hủy</span>;
      default:
        return <span style={{ padding: "4px 8px", background: "#f3f4f6", color: "#4b5563", borderRadius: "6px", fontSize: "12px", fontWeight: 600 }}>Chờ xử lý</span>;
    }
  };

  return (
    <div className="admin-dashboard">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">EVA MANAGEMENT</span>
          <h1>Tổng quan</h1>
          <p>Chào mừng trở lại! Đây là tình hình cửa hàng EVA.</p>
        </div>

        <div className="admin-current-date">
          {new Date().toLocaleDateString("vi-VN", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
          })}
        </div>
      </div>

      {error && (
        <div style={{ padding: "12px 16px", background: "#fee2e2", color: "#dc2626", borderRadius: "8px", marginBottom: "20px" }}>
          {error}
        </div>
      )}

      {/* 4 THẺ THỐNG KÊ CHÍNH */}
      <section className="admin-stats-grid">
        <StatCard
          title="Tổng sản phẩm"
          value={loading ? "..." : String(stats?.products.total ?? 0)}
          description={`${stats?.products.active ?? 0} sản phẩm đang kinh doanh`}
          icon={Package}
        />

        <StatCard
          title="Đơn hàng"
          value={loading ? "..." : String(stats?.orders.total ?? 0)}
          description={`${stats?.orders.pending ?? 0} đơn đang chờ xử lý`}
          icon={ShoppingBag}
        />

        <StatCard
          title="Khách hàng"
          value={loading ? "..." : String(stats?.customers.total ?? 0)}
          description="Tài khoản khách hàng"
          icon={Users}
        />

        <StatCard
          title="Doanh thu"
          value={loading ? "..." : formatPrice(stats?.revenue.total ?? 0)}
          description="Tổng doanh thu hợp lệ"
          icon={Wallet}
        />
      </section>

      {/* BIỂU ĐỒ DOANH THU & ĐƠN HÀNG THEO THÁNG */}
      <section style={{ margin: "24px 0" }}>
        <div className="admin-panel" style={{ padding: "24px", background: "#fff", borderRadius: "12px", border: "1px solid #eee9e5" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "18px", color: "#202a3d" }}>Doanh thu 6 tháng gần nhất</h2>
              <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#6b7280" }}>
                Thống kê dòng tiền kinh doanh và số đơn hàng thực tế
              </p>
            </div>
            <TrendingUp size={20} color="#059669" />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: `repeat(${stats?.monthlyRevenue.length || 6}, 1fr)`, gap: "12px", alignItems: "flex-end", height: "180px", padding: "10px 0" }}>
            {stats?.monthlyRevenue.map((m, idx) => {
              const maxVal = Math.max(...(stats.monthlyRevenue.map((x) => Number(x.doanh_thu)) || [1]));
              const heightPct = maxVal > 0 ? Math.max(15, Math.round((Number(m.doanh_thu) / maxVal) * 100)) : 15;
              return (
                <div key={idx} style={{ display: "flex", flexDirection: "column", alignItems: "center", height: "100%", justifyContent: "flex-end" }}>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: "#111827", marginBottom: "6px" }}>
                    {formatPrice(m.doanh_thu)}
                  </span>
                  <div
                    style={{
                      width: "100%",
                      maxWidth: "46px",
                      height: `${heightPct}%`,
                      background: "linear-gradient(180deg, #ea580c 0%, #c2410c 100%)",
                      borderRadius: "6px 6px 0 0",
                      transition: "height 0.4s ease",
                    }}
                    title={`${m.so_don} đơn hàng`}
                  />
                  <span style={{ fontSize: "12px", fontWeight: 600, color: "#4b5563", marginTop: "8px" }}>
                    {m.thang}
                  </span>
                  <small style={{ fontSize: "11px", color: "#9ca3af" }}>{m.so_don} đơn</small>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* DANH SÁCH 5 ĐƠN HÀNG MỚI NHẤT & TOP SẢN PHẨM BÁN CHẠY */}
      <section className="admin-dashboard-grid" style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: "24px" }}>
        {/* Đơn hàng gần đây */}
        <div className="admin-panel" style={{ padding: "24px", background: "#fff", borderRadius: "12px", border: "1px solid #eee9e5" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "18px", color: "#202a3d" }}>Đơn hàng mới nhất</h2>
              <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#6b7280" }}>Các đơn vừa được đặt qua hệ thống</p>
            </div>
            <Link to="/admin/orders" style={{ display: "flex", alignItems: "center", gap: "4px", fontSize: "13px", color: "#ea580c", textDecoration: "none", fontWeight: 600 }}>
              Xem tất cả <ArrowUpRight size={14} />
            </Link>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #e5e7eb", textAlign: "left", color: "#6b7280" }}>
                  <th style={{ padding: "10px 8px" }}>Mã đơn</th>
                  <th style={{ padding: "10px 8px" }}>Khách hàng</th>
                  <th style={{ padding: "10px 8px" }}>Tổng tiền</th>
                  <th style={{ padding: "10px 8px" }}>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {stats?.recentOrders.map((ord) => (
                  <tr key={ord.ma_dh} style={{ borderBottom: "1px solid #f3f4f6" }}>
                    <td style={{ padding: "12px 8px", fontWeight: 700 }}>#{ord.ma_dh}</td>
                    <td style={{ padding: "12px 8px" }}>
                      <strong>{ord.ten_khach_hang}</strong>
                      {ord.so_dien_thoai && <small style={{ display: "block", color: "#6b7280" }}>{ord.so_dien_thoai}</small>}
                    </td>
                    <td style={{ padding: "12px 8px", fontWeight: 600, color: "#111827" }}>
                      {formatPrice(ord.tong_tien)}
                    </td>
                    <td style={{ padding: "12px 8px" }}>
                      {getStatusBadge(ord.trang_thai)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top sản phẩm bán chạy */}
        <div className="admin-panel" style={{ padding: "24px", background: "#fff", borderRadius: "12px", border: "1px solid #eee9e5" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "18px", color: "#202a3d" }}>Sản phẩm bán chạy</h2>
              <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#6b7280" }}>Top sản phẩm được mua nhiều nhất</p>
            </div>
            <Sparkles size={18} color="#ea580c" />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {stats?.topProducts.map((p, idx) => (
              <div key={p.ma_sp} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "8px 0", borderBottom: idx < stats.topProducts.length - 1 ? "1px solid #f3f4f6" : "none" }}>
                <img
                  src={p.hinh_anh || "https://placehold.co/60x60"}
                  alt={p.ten_sp}
                  style={{ width: "48px", height: "48px", borderRadius: "6px", objectFit: "cover" }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ fontSize: "13px", color: "#111827", display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.ten_sp}
                  </strong>
                  <span style={{ fontSize: "12px", color: "#ea580c", fontWeight: 600 }}>
                    {formatPrice(p.gia_khuyen_mai ?? p.gia)}
                  </span>
                </div>
                <div style={{ textAlign: "right" }}>
                  <span style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#059669" }}>
                    {p.da_ban}
                  </span>
                  <small style={{ color: "#6b7280", fontSize: "11px" }}>đã bán</small>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

export default AdminDashboard;

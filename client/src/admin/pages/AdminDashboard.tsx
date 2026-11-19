import {
  Package,
  ShoppingBag,
  Users,
  Wallet,
  ArrowUpRight,
} from "lucide-react";
import StatCard from "../components/StatCard";

function AdminDashboard() {
  return (
    <div className="admin-dashboard">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">EVA MANAGEMENT</span>
          <h1>Tổng quan</h1>
          <p>Chào mừng trở lại! Đây là tình hình cửa hàng EVA.</p>
        </div>

        <div className="admin-current-date">
          {new Date().toLocaleDateString("vi-VN")}
        </div>
      </div>

      <section className="admin-stats-grid">
        <StatCard
          title="Tổng sản phẩm"
          value="—"
          description="Sản phẩm đang kinh doanh"
          icon={Package}
        />

        <StatCard
          title="Đơn hàng"
          value="—"
          description="Tổng số đơn hàng"
          icon={ShoppingBag}
        />

        <StatCard
          title="Khách hàng"
          value="—"
          description="Tài khoản khách hàng"
          icon={Users}
        />

        <StatCard
          title="Doanh thu"
          value="—"
          description="Tổng doanh thu"
          icon={Wallet}
        />
      </section>

      <section className="admin-dashboard-grid">
        <div className="admin-panel admin-overview-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>Tổng quan kinh doanh</h2>
              <p>Theo dõi hoạt động cửa hàng</p>
            </div>
            <span className="admin-panel-icon">
              <ArrowUpRight size={19} />
            </span>
          </div>

          <div className="admin-empty-state">
            <div className="admin-empty-icon">
              <Wallet size={25} />
            </div>
            <strong>Chưa có dữ liệu thống kê</strong>
            <p>
              Dữ liệu doanh thu và hoạt động kinh doanh sẽ hiển thị tại đây
              sau khi kết nối API thống kê.
            </p>
          </div>
        </div>

        <div className="admin-panel admin-quick-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>Quản lý nhanh</h2>
              <p>Các khu vực thường sử dụng</p>
            </div>
          </div>

          <div className="admin-quick-links">
            <a href="/admin/products">
              <Package size={19} />
              <span>Quản lý sản phẩm</span>
              <ArrowUpRight size={16} />
            </a>

            <a href="/admin/orders">
              <ShoppingBag size={19} />
              <span>Quản lý đơn hàng</span>
              <ArrowUpRight size={16} />
            </a>

            <a href="/admin/inventory">
              <Wallet size={19} />
              <span>Kiểm tra kho hàng</span>
              <ArrowUpRight size={16} />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

export default AdminDashboard;
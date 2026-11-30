import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  Package,
  ShoppingBag,
  Users,
  Wallet,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import StatCard from "../components/StatCard";
import DashboardOverview from "../components/DashboardOverview";
import { getDashboardStats } from "../../services/dashboardService";
import { contentApiError } from "../../services/contentApiError";
import { formatPrice } from "../../services/productService";
import type { DashboardStats } from "../../types/dashboard";
import "../styles/dashboard.css";

type DashboardResult = { requestKey: string } & (
  { status: "error"; message: string } | { status: "ready"; stats: DashboardStats }
);
const countFormat = new Intl.NumberFormat("vi-VN");
const dateFormat = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

function AdminDashboard() {
  const { key } = useLocation();
  const [result, setResult] = useState<DashboardResult | null>(null);
  const [revision, setRevision] = useState(0);
  const requestKey = `${key}:${revision}`;
  const state = result?.requestKey === requestKey ? result : null;
  const loading = state === null;
  const stats = state?.status === "ready" ? state.stats : null;
  const placeholder = loading ? "Đang tải…" : "Không khả dụng";

  useEffect(() => {
    const controller = new AbortController();
    getDashboardStats(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ requestKey, status: "ready", stats: data });
    }).catch((error) => {
      if (!controller.signal.aborted) {
        setResult({ requestKey, status: "error", message: contentApiError(error, "Không thể tải thống kê Dashboard.") });
      }
    });
    return () => controller.abort();
  }, [requestKey]);

  useEffect(() => {
    const refreshRestoredDashboard = (event: PageTransitionEvent) => {
      if (event.persisted) setRevision((value) => value + 1);
    };
    window.addEventListener("pageshow", refreshRestoredDashboard);
    return () => window.removeEventListener("pageshow", refreshRestoredDashboard);
  }, []);

  const reload = () => {
    setRevision((value) => value + 1);
  };

  return (
    <div className="admin-dashboard">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">EVA MANAGEMENT</span>
          <h1>Tổng quan</h1>
          <p>Chào mừng trở lại! Đây là tình hình cửa hàng EVA.</p>
        </div>

        <div className="dashboard-toolbar">
          <div className="admin-current-date">{dateFormat.format(new Date())}</div>
          <button type="button" className="dashboard-refresh" onClick={reload} disabled={loading}>
            <RefreshCw size={15} /> Làm mới
          </button>
        </div>
      </div>

      <section className="admin-stats-grid" aria-label="Chỉ số cửa hàng" aria-busy={loading} data-state={state?.status ?? "loading"}>
        <StatCard
          title="Tổng sản phẩm"
          value={stats ? countFormat.format(stats.product_count) : placeholder}
          description="Sản phẩm đang kinh doanh"
          icon={Package}
        />

        <StatCard
          title="Đơn hàng"
          value={stats ? countFormat.format(stats.order_count) : placeholder}
          description="Tổng số đơn hàng"
          icon={ShoppingBag}
        />

        <StatCard
          title="Khách hàng"
          value={stats ? countFormat.format(stats.customer_count) : placeholder}
          description="Tài khoản khách hàng"
          icon={Users}
        />

        <StatCard
          title="Doanh thu"
          value={stats ? formatPrice(stats.completed_revenue) : placeholder}
          description="Tổng tiền đơn đã hoàn thành"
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

          {stats && <DashboardOverview stats={stats} />}
          {loading && <div className="admin-empty-state"><p role="status">Đang tải thống kê…</p></div>}
          {state?.status === "error" && (
            <div className="admin-empty-state dashboard-error">
              <p role="alert">{state.message}</p>
              <button type="button" className="dashboard-refresh" onClick={reload}>Thử lại</button>
            </div>
          )}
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

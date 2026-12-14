/**
 * [File]: AdminSidebar.tsx
 * [Khu vực]: Admin Layout
 * [Mô tả]: Menu điều hướng bên trái của khu vực /admin
 * [Hàm / Thành phần chính]: menuGroups, AdminSidebar, brandName, brandSubtitle, Icon
 */
import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  Tags,
  Warehouse,
  ShoppingBag,
  Users,
  Image,
  Settings,
  ArrowLeft,
  Percent,
  Shirt,
} from "lucide-react";
import { useStoreSettings } from "../../contexts/store-settings-context";

const menuGroups = [
  {
    title: "TỔNG QUAN",
    items: [
      { label: "Dashboard", path: "/admin", icon: LayoutDashboard },
    ],
  },
  {
    title: "QUẢN LÝ CỬA HÀNG",
    items: [
      { label: "Sản phẩm", path: "/admin/products", icon: Package },
      { label: "Danh mục", path: "/admin/categories", icon: Tags },
      { label: "Kho hàng", path: "/admin/inventory", icon: Warehouse },
      { label: "Đơn hàng", path: "/admin/orders", icon: ShoppingBag },
      { label: "Khách hàng", path: "/admin/customers", icon: Users },
      { label: "Mã giảm giá & Sale", path: "/admin/sales", icon: Percent },
    ],
  },
  {
    title: "NỘI DUNG",
    items: [
      { label: "Clothing Rack", path: "/admin/clothing-rack", icon: Shirt },
      { label: "Banner", path: "/admin/banners", icon: Image },
      { label: "Cài đặt", path: "/admin/settings", icon: Settings },
    ],
  },
];

function AdminSidebar() {
  const { settings } = useStoreSettings();
  const brandName = settings.ten_thuong_hieu?.trim() || "EVA";
  const brandSubtitle = settings.tagline?.trim() || "ELEGANCE & STYLE";

  return (
    <aside className="admin-sidebar">
      <div className="admin-brand">
        {settings.url_logo ? (
          <img
            src={settings.url_logo}
            alt={brandName}
            style={{
              maxHeight: 46,
              maxWidth: 165,
              objectFit: "contain",
              marginBottom: 6,
            }}
          />
        ) : (
          <span className="admin-brand-name">{brandName}</span>
        )}
        <span className="admin-brand-subtitle">{brandSubtitle.toUpperCase()}</span>
        <span className="admin-brand-label">ADMINISTRATION</span>
      </div>

      <nav className="admin-navigation">
        {menuGroups.map((group) => (
          <div className="admin-menu-group" key={group.title}>
            <p className="admin-menu-title">{group.title}</p>

            {group.items.map((item) => {
              const Icon = item.icon;

              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === "/admin"}
                  className={({ isActive }) =>
                    `admin-nav-link ${isActive ? "active" : ""}`
                  }
                >
                  <Icon size={18} strokeWidth={1.7} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="admin-sidebar-bottom">
        <NavLink to="/" className="admin-back-link">
          <ArrowLeft size={17} />
          <span>Về trang cửa hàng</span>
        </NavLink>
      </div>
    </aside>
  );
}

export default AdminSidebar;
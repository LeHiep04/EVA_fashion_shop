import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  Tags,
  Warehouse,
  ShoppingBag,
  Users,
  Image,
  Percent,
  Shirt,
  Settings,
  ArrowLeft,
} from "lucide-react";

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
      { label: "Đối soát SePay", path: "/admin/sepay", icon: ShoppingBag },
      { label: "Khách hàng", path: "/admin/customers", icon: Users },
      { label: "Flash Sale & Voucher", path: "/admin/sales", icon: Percent },
    ],
  },
  {
    title: "NỘI DUNG",
    items: [
      { label: "Clothing Rack", path: "/admin/clothing-rack", icon: Shirt },
      { label: "Banner", path: "/admin/banners", icon: Image },
      { label: "Cài đặt", path: "/admin/settings", icon: Settings },
      { label: "Bảo mật", path: "/admin/security", icon: Settings },
    ],
  },
];

function AdminSidebar() {
  return (
    <aside className="admin-sidebar">
      <div className="admin-brand">
        <span className="admin-brand-name">EVA</span>
        <span className="admin-brand-subtitle">ELEGANCE & STYLE</span>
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

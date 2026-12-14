/**
 * [File]: AdminLayout.tsx
 * [Khu vực]: Admin Layout
 * [Mô tả]: Khung bố cục khu vực quản trị /admin (Sidebar + Header + Outlet)
 * [Hàm / Thành phần chính]: AdminLayout
 */
import { Outlet } from "react-router-dom";
import AdminSidebar from "../components/AdminSidebar";
import AdminHeader from "../components/AdminHeader";
import "../styles/admin.css";

function AdminLayout() {
  return (
    <div className="admin-layout">
      <AdminSidebar />

      <div className="admin-main">
        <AdminHeader />

        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default AdminLayout;
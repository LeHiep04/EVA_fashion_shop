import { useRef } from "react";
import { Outlet } from "react-router-dom";
import ScrollToTop from "../../components/layout/ScrollToTop";
import AdminSidebar from "../components/AdminSidebar";
import AdminHeader from "../components/AdminHeader";
import "../styles/admin.css";

function AdminLayout() {
  const mainRef = useRef<HTMLDivElement>(null);

  return (
    <div className="admin-layout">
      <AdminSidebar />

      <div className="admin-main" ref={mainRef}>
        <AdminHeader />

        <main className="admin-content">
          <Outlet />
        </main>
      </div>
      <ScrollToTop containerRef={mainRef} />
    </div>
  );
}

export default AdminLayout;

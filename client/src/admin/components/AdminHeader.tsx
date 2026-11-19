import { Bell, Search } from "lucide-react";

function AdminHeader() {
  return (
    <header className="admin-header">
      <div className="admin-header-search">
        <Search size={18} />
        <input type="text" placeholder="Tìm kiếm..." />
      </div>

      <div className="admin-header-actions">
        <button
          type="button"
          className="admin-notification-button"
          aria-label="Thông báo"
        >
          <Bell size={19} />
          <span className="admin-notification-dot" />
        </button>

        <div className="admin-user">
          <div className="admin-user-avatar">A</div>
          <div className="admin-user-info">
            <strong>Administrator</strong>
            <span>Quản trị viên</span>
          </div>
        </div>
      </div>
    </header>
  );
}

export default AdminHeader;
function AdminHeader() {
  return (
    <header className="admin-header">
      <div className="admin-header-actions">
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

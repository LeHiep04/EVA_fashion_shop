/**
 * [File]: AdminHeader.tsx
 * [Khu vực]: Admin Layout
 * [Mô tả]: Thanh tiêu đề trang quản trị hiển thị tên Admin và nút đăng xuất
 * [Hàm / Thành phần chính]: AdminHeader
 */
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

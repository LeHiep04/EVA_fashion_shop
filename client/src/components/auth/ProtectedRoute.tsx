/**
 * [File]: ProtectedRoute.tsx
 * [Khu vực]: Bảo vệ Route UI
 * [Mô tả]: Chốt chặn Route ở Frontend: kiểm tra đăng nhập và vai_tro (CUSTOMER / ADMIN)
 * [Hàm / Thành phần chính]: ProtectedRoute, location
 */

import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../contexts/useAuth";

interface ProtectedRouteProps {
  allowedRoles?: ("ADMIN" | "CUSTOMER")[];
}

const ProtectedRoute = ({ allowedRoles }: ProtectedRouteProps) => {
  const { user, loading, isAuthenticated } = useAuth();
  const location = useLocation();

  // Đang kiểm tra token và thông tin tài khoản
  if (loading) {
    return (
      <div className="auth-loading">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  // Chưa đăng nhập
  if (!isAuthenticated || !user) {
    return (
      <Navigate
        to="/login"
        state={{ from: location }}
        replace
      />
    );
  }

  // Đã đăng nhập nhưng không đủ quyền
  if (allowedRoles && !allowedRoles.includes(user.vai_tro)) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;

import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../contexts/useAuth";
import { currentSession } from "../../services/sessionClient";

interface ProtectedRouteProps {
  allowedRoles?: ("ADMIN" | "CUSTOMER")[];
}

const ProtectedRoute = ({ allowedRoles }: ProtectedRouteProps) => {
  const {
    user,
    loading,
    isAuthenticated,
    recoveryCodes,
  } = useAuth();

  const location = useLocation();

  // Đang hoàn tất thay đổi MFA Admin.
  // Không cho truy cập nội dung quản trị.
  if (
    allowedRoles?.length === 1 &&
    allowedRoles[0] === "ADMIN" &&
    recoveryCodes?.length &&
    !currentSession()
  ) {
    return <Navigate to="/mfa/recovery-codes" replace />;
  }

  // Đang kiểm tra phiên đăng nhập.
  if (loading) {
    return (
      <div className="auth-loading">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  // Chưa đăng nhập hoặc phiên không còn hợp lệ.
  if (!isAuthenticated || !user || !currentSession()) {
    return (
      <Navigate
        to="/login"
        state={{ from: location }}
        replace
      />
    );
  }

  // Không đủ quyền truy cập.
  if (allowedRoles && !allowedRoles.includes(user.vai_tro)) {
    return <Navigate to="/" replace />;
  }

  return (
    <Outlet
      key={currentSession()?.sessionId ?? String(user.ma_tk)}
    />
  );
};

export default ProtectedRoute;
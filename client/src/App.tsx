
import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";

import MainLayout from "./components/layout/MainLayout";
import ScrollToTop from "./components/layout/ScrollToTop";
import Home from "./pages/Home";
import Cart from "./pages/Cart";
import About from "./pages/About";
import SupportPage from "./pages/SupportPage";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import { AuthProvider } from "./contexts/AuthProvider";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Addresses from "./pages/Addresses";
import Checkout from "./pages/Checkout";
import SepayPayment from "./pages/SepayPayment";
import OrderSuccess from "./pages/OrderSuccess";
import MyOrders from "./pages/MyOrders";
import OrderDetail from "./pages/OrderDetail";
import AdminLayout from "./admin/layouts/AdminLayout";
import AdminProducts from "./admin/pages/AdminProducts";
import AdminCategories from "./admin/pages/AdminCategories";
import AdminClothingRack from "./admin/pages/AdminClothingRack";
import AdminInventory from "./admin/pages/AdminInventory";
import AdminOrders from "./admin/pages/AdminOrders";
import AdminCustomers from "./admin/pages/AdminCustomers";
import AdminSecurity from "./admin/pages/AdminSecurity";
import MfaRecoveryCodes from "./pages/MfaRecoveryCodes";
import { CartProvider } from "./contexts/CartContext";

const Products = lazy(() => import("./pages/Products"));
const ProductDetail = lazy(() => import("./pages/ProductDetail"));
const Profile = lazy(() => import("./pages/Profile"));
const TryOnHistory = lazy(() => import("./pages/TryOnHistory"));
const AdminDashboard = lazy(() => import("./admin/pages/AdminDashboard"));
const AdminBanners = lazy(() => import("./admin/pages/AdminBanners"));
const AdminSales = lazy(() => import("./admin/pages/AdminSales"));
const AdminStoreSettings = lazy(() => import("./admin/pages/AdminStoreSettings"));
const AdminSepayTransactions = lazy(() => import("./admin/pages/AdminSepayTransactions"));
const adminLoading = <p role="status">Đang tải trang quản trị…</p>;

function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <AuthProvider>
        <CartProvider>
          <Routes>
            <Route path="/mfa/recovery-codes" element={<MfaRecoveryCodes />} />
            {/* Khu vực khách hàng */}
            <Route element={<MainLayout />}>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/products" element={<Products />} />
              <Route path="/products/:id" element={<ProductDetail />} />
              <Route path="/cart" element={<Cart />} />
              <Route path="/styles" element={<Navigate to="/#phong-cach" replace />} />
              <Route path="/about" element={<About />} />
              <Route path="/huong-dan-mua-hang" element={<SupportPage type="shopping-guide" />} />
              <Route path="/chinh-sach-doi-tra" element={<SupportPage type="return-policy" />} />
              <Route path="/chinh-sach-van-chuyen" element={<SupportPage type="shipping-policy" />} />
              <Route path="/lien-he" element={<SupportPage type="contact" />} />
              <Route path="/dieu-khoan-su-dung" element={<SupportPage type="terms" />} />
            </Route>

            {/* Khu vực quản trị */}
            <Route element={<ProtectedRoute allowedRoles={["ADMIN"]} />}>
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<Suspense fallback={adminLoading}><AdminDashboard /></Suspense>} />
                <Route path="products" element={<AdminProducts />} />
                <Route path="categories" element={<AdminCategories />} />
                <Route path="clothing-rack" element={<AdminClothingRack />} />
                <Route path="banners" element={<Suspense fallback={adminLoading}><AdminBanners /></Suspense>} />
                <Route path="settings" element={<Suspense fallback={adminLoading}><AdminStoreSettings /></Suspense>} />
                <Route path="inventory" element={<AdminInventory />} />
                <Route path="orders" element={<AdminOrders />} />
                <Route path="sepay" element={<Suspense fallback={adminLoading}><AdminSepayTransactions /></Suspense>} />
                <Route path="customers" element={<AdminCustomers />} />
                <Route path="security" element={<AdminSecurity />} />
                <Route path="sales" element={<Suspense fallback={adminLoading}><AdminSales /></Suspense>} />
              </Route>
            </Route>

            {/* Khu vực thanh toán */}
            <Route element={<ProtectedRoute allowedRoles={["CUSTOMER"]} />}>
              <Route element={<MainLayout showChatbot={false} />}>
                <Route path="/checkout" element={<Checkout />} />
                <Route path="/checkout/sepay/:id" element={<SepayPayment />} />
              </Route>
              <Route element={<MainLayout />}>
                <Route path="/checkout/success" element={<OrderSuccess />} />
                <Route path="/addresses" element={<Addresses />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/my-orders" element={<MyOrders />} />
                <Route path="/try-on/history" element={<TryOnHistory />} />
                <Route path="/orders" element={<MyOrders />} />
                <Route path="/orders/:id" element={<OrderDetail />} />
              </Route>
            </Route>

          </Routes>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;

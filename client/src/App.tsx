/**
 * [File]: App.tsx
 * [Khu vực]: Điều hướng & Cấu trúc App
 * [Mô tả]: Định nghĩa toàn bộ Route (Khách hàng, Đăng nhập, Thanh toán, /admin) và bọc 3 Context toàn cục
 * [Hàm / Thành phần chính]: App
 */

import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";

import MainLayout from "./components/layout/MainLayout";
import Home from "./pages/Home";
import Products from "./pages/Products";
import ProductDetail from "./pages/ProductDetail";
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
import Profile from "./pages/Profile";
import TryOnHistory from "./pages/TryOnHistory";
import AdminLayout from "./admin/layouts/AdminLayout";
import AdminDashboard from "./admin/pages/AdminDashboard";
import AdminProducts from "./admin/pages/AdminProducts";
import AdminCategories from "./admin/pages/AdminCategories";
import AdminInventory from "./admin/pages/AdminInventory";
import AdminOrders from "./admin/pages/AdminOrders";
import AdminCustomers from "./admin/pages/AdminCustomers";
import AdminSales from "./admin/pages/AdminSales";
import AdminBanners from "./admin/pages/AdminBanners";
import AdminClothingRack from "./admin/pages/AdminClothingRack";
import AdminSettings from "./admin/pages/AdminSettings";
import { CartProvider } from "./contexts/CartContext";
import { StoreSettingsProvider } from "./contexts/StoreSettingsContext";

function App() {
  return (
    <BrowserRouter>
      <StoreSettingsProvider>
        <AuthProvider>
          <CartProvider>
            <Routes>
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
                <Route
                  path="/huong-dan-mua-hang"
                  element={<SupportPage type="shopping-guide" />}
                />
                <Route
                  path="/chinh-sach-doi-tra"
                  element={<SupportPage type="return-policy" />}
                />
                <Route
                  path="/chinh-sach-van-chuyen"
                  element={<SupportPage type="shipping-policy" />}
                />
                <Route
                  path="/lien-he"
                  element={<SupportPage type="contact" />}
                />
                <Route
                  path="/dieu-khoan-su-dung"
                  element={<SupportPage type="terms" />}
                />
              </Route>

              {/* Khu vực quản trị */}
              <Route element={<ProtectedRoute allowedRoles={["ADMIN"]} />}>
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<AdminDashboard />} />
                  <Route path="products" element={<AdminProducts />} />
                  <Route path="categories" element={<AdminCategories />} />
                  <Route path="inventory" element={<AdminInventory />} />
                  <Route path="orders" element={<AdminOrders />} />
                  <Route path="customers" element={<AdminCustomers />} />
                  <Route path="sales" element={<AdminSales />} />
                  <Route path="clothing-rack" element={<AdminClothingRack />} />
                  <Route path="banners" element={<AdminBanners />} />
                  <Route path="settings" element={<AdminSettings />} />
                </Route>
              </Route>

              {/* Khu vực thông tin cá nhân */}
              <Route element={<ProtectedRoute allowedRoles={["CUSTOMER", "ADMIN"]} />}>
                <Route element={<MainLayout />}>
                  <Route path="/profile" element={<Profile />} />
                </Route>
              </Route>

              {/* Khu vực thanh toán & đơn hàng */}
              <Route element={<ProtectedRoute allowedRoles={["CUSTOMER", "ADMIN"]} />}>
                <Route element={<MainLayout />}>
                  <Route path="/checkout" element={<Checkout />} />
                  <Route path="/checkout/sepay/:id" element={<SepayPayment />} />
                  <Route path="/checkout/success" element={<OrderSuccess />} />
                  <Route path="/addresses" element={<Addresses />} />
                  <Route path="/my-orders" element={<MyOrders />} />
                  <Route path="/orders" element={<MyOrders />} />
                  <Route path="/orders/:id" element={<OrderDetail />} />
                  <Route path="/try-on-history" element={<TryOnHistory />} />
                </Route>
              </Route>

            </Routes>
          </CartProvider>
        </AuthProvider>
      </StoreSettingsProvider>
    </BrowserRouter>
  );
}

export default App;

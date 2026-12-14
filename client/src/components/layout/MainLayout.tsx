/**
 * [File]: MainLayout.tsx
 * [Khu vực]: Layout Dùng chung
 * [Mô tả]: Khung giao diện chuẩn cho toàn bộ trang khách hàng (Header + Outlet + Footer + Chatbot)
 * [Hàm / Thành phần chính]: MainLayout
 */
import { Outlet } from "react-router-dom";
import Header from "./Header";
import Footer from "./Footer";
import Chatbot from "../chatbot/Chatbot";

const MainLayout = () => {
  return (
    <>
      <Header />

      <main className="main-content">
        <Outlet />
      </main>

      <Footer />
      <Chatbot />
    </>
  );
};

export default MainLayout;
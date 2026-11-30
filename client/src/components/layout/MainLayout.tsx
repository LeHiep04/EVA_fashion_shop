import { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Header from "./Header";
import Footer from "./Footer";
import Chatbot from "../chatbot/Chatbot";
import StoreSettingsProvider from "../../contexts/StoreSettingsProvider";
import PageLoader from "./PageLoader";
import StorefrontPageBoundary from "./StorefrontPageBoundary";
import "../../styles/storefront-transition.css";

const MainLayout = () => {
  const { pathname } = useLocation();

  return (
    <StoreSettingsProvider>
      <Header />

      <main className="main-content">
        <div key={pathname} className="storefront-page">
          <StorefrontPageBoundary>
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </StorefrontPageBoundary>
        </div>
      </main>

      <Footer />
      <Chatbot />
    </StoreSettingsProvider>
  );
};

export default MainLayout;

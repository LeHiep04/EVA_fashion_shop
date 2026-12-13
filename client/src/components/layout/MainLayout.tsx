import { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Header from "./Header";
import Footer from "./Footer";
import Chatbot from "../chatbot/Chatbot";
import StoreSettingsProvider from "../../contexts/StoreSettingsProvider";
import PageLoader from "./PageLoader";
import StorefrontPageBoundary from "./StorefrontPageBoundary";
import { FlashSaleContext, useFlashSaleSchedule } from "../../hooks/useFlashSale";
import "../../styles/storefront-transition.css";

const MainLayout = ({ showChatbot = true }: { showChatbot?: boolean }) => {
  const { pathname } = useLocation();
  const flashSale = useFlashSaleSchedule();

  return (
    <StoreSettingsProvider>
      <FlashSaleContext.Provider value={flashSale}>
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
        {showChatbot && <Chatbot />}
      </FlashSaleContext.Provider>
    </StoreSettingsProvider>
  );
};

export default MainLayout;

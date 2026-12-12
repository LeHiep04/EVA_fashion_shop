import { createContext, useContext } from "react";
import type { StoreSettings } from "../types/storeSettings";
import type { FreeShippingPolicy } from "../utils/shippingPolicy";

interface StoreSettingsState {
  settings: StoreSettings;
  status: "loading" | "ready" | "error";
  shippingPolicy?: FreeShippingPolicy;
}

export const initialStoreSettings: StoreSettingsState = {
  settings: {
    brand_name: "EVA",
    tagline: "Thanh lịch & phong cách",
    description: "Tôn vinh vẻ đẹp riêng của bạn qua từng phong cách.",
    logo_url: "",
    contact_email: "support@eva-fashion.vn",
    contact_phone: "1900 0000",
    address: "",
    header_announcement: "",
    footer_copyright: "© 2026 EVA. Bảo lưu mọi quyền.",
  },
  status: "loading",
};

export const StoreSettingsContext = createContext(initialStoreSettings);

export function useStoreSettings() {
  return useContext(StoreSettingsContext);
}

/**
 * [File]: store-settings-context.ts
 * [Khu vực]: Context toàn cục
 * [Mô tả]: Khai báo React Context cho StoreSettings
 * [Hàm / Thành phần chính]: StoreSettingsContext, useStoreSettings
 */
import { createContext, useContext } from "react";
import {
  DEFAULT_STORE_SETTINGS,
  type StoreSettings,
} from "../services/settingsService";

export interface StoreSettingsContextValue {
  settings: StoreSettings;
  loading: boolean;
  setSettings: (next: StoreSettings) => void;
  refreshSettings: () => Promise<void>;
}

export const StoreSettingsContext = createContext<StoreSettingsContextValue>({
  settings: DEFAULT_STORE_SETTINGS,
  loading: false,
  setSettings: () => {},
  refreshSettings: async () => {},
});

export function useStoreSettings() {
  return useContext(StoreSettingsContext);
}

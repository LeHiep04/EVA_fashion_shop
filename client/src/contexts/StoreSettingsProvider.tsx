import { useEffect, useState, type ReactNode } from "react";
import { getStoreSettings } from "../services/storeSettingsService";
import { initialStoreSettings, StoreSettingsContext } from "./storeSettingsContext";

export default function StoreSettingsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initialStoreSettings);

  useEffect(() => {
    const controller = new AbortController();
    getStoreSettings(controller.signal).then((settings) => {
      if (!controller.signal.aborted) setState({ status: "ready", settings });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ ...initialStoreSettings, status: "error" });
    });
    return () => controller.abort();
  }, []);

  return <StoreSettingsContext.Provider value={state}>{children}</StoreSettingsContext.Provider>;
}

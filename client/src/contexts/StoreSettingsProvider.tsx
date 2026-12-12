import { useEffect, useState, type ReactNode } from "react";
import { getFreeShippingPolicy, getStoreSettings } from "../services/storeSettingsService";
import { initialStoreSettings, StoreSettingsContext } from "./storeSettingsContext";
import type { FreeShippingPolicy } from "../utils/shippingPolicy";

export default function StoreSettingsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initialStoreSettings);
  const [shippingPolicy, setShippingPolicy] = useState<FreeShippingPolicy>();

  useEffect(() => {
    const controller = new AbortController();
    getStoreSettings(controller.signal).then((settings) => {
      if (!controller.signal.aborted) setState({ status: "ready", settings });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ ...initialStoreSettings, status: "error" });
    });
    getFreeShippingPolicy(controller.signal).then((policy) => {
      if (!controller.signal.aborted) setShippingPolicy(policy);
    }).catch(() => { /* Keep the policy hidden until its threshold is known. */ });
    return () => controller.abort();
  }, []);

  return <StoreSettingsContext.Provider value={{ ...state, shippingPolicy }}>{children}</StoreSettingsContext.Provider>;
}

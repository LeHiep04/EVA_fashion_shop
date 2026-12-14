import api, { publicApi } from "./api";
import type { StoreSettings } from "../types/storeSettings";
import type { FreeShippingPolicy } from "../utils/shippingPolicy";

const publicPath = "/store-settings";
const adminPath = `${publicPath}/admin`;

interface SettingsResponse {
  success: boolean;
  data: StoreSettings;
}

function readResponse(response: SettingsResponse) {
  if (!response?.success || !response.data) throw new Error("Không thể đọc cài đặt cửa hàng.");
  return response.data;
}

export async function getStoreSettings(signal?: AbortSignal) {
  const { data } = await publicApi.get<SettingsResponse>(publicPath, { signal });
  return readResponse(data);
}

export async function getFreeShippingPolicy(signal: AbortSignal) {
  const { data } = await publicApi.get<{ success: boolean; data: FreeShippingPolicy }>(`${publicPath}/shipping-policy`, { signal });
  const policy = data.data;
  if (!data.success || !Number.isSafeInteger(policy?.threshold) || policy.threshold <= 0) {
    throw new Error("Không thể đọc chính sách vận chuyển.");
  }
  return policy;
}

export async function getAdminStoreSettings(signal?: AbortSignal) {
  const { data } = await api.get<SettingsResponse>(adminPath, { signal });
  return readResponse(data);
}

export async function saveStoreSettings(form: FormData) {
  const { data } = await api.put<SettingsResponse>(adminPath, form);
  return readResponse(data);
}

import api from "./api";
import type { StoreSettings } from "../types/storeSettings";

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
  const { data } = await api.get<SettingsResponse>(publicPath, { signal });
  return readResponse(data);
}

export async function getAdminStoreSettings(signal?: AbortSignal) {
  const { data } = await api.get<SettingsResponse>(adminPath, { signal });
  return readResponse(data);
}

export async function saveStoreSettings(form: FormData) {
  const { data } = await api.put<SettingsResponse>(adminPath, form);
  return readResponse(data);
}

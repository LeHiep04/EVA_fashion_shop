
import { isAxiosError } from "axios";
import api, { publicApi } from "./api";
import type {
  ClothingRackDirection,
  ClothingRackItem,
  ClothingRackVisibility,
} from "../types/clothingRack";

const publicPath = "/clothing-rack";
const adminPath = `${publicPath}/admin`;

interface RackListResponse {
  success: boolean;
  data: ClothingRackItem[];
}

async function readRack(
  client: typeof api,
  path: string,
  signal?: AbortSignal
) {
  const { data } = await client.get<RackListResponse>(path, { signal });

  if (!data?.success || !Array.isArray(data.data)) {
    throw new Error("Không thể tải tủ đồ.");
  }

  return data.data;
}

export function getClothingRack(signal?: AbortSignal) {
  return readRack(publicApi, publicPath, signal);
}

export function getAdminClothingRack(signal?: AbortSignal) {
  return readRack(api, adminPath, signal);
}

export async function saveClothingRackItem(form: FormData, id?: number) {
  if (id === undefined) {
    await api.post(adminPath, form);
  } else {
    await api.put(`${adminPath}/${id}`, form);
  }
}

export async function setClothingRackVisibility(
  id: number,
  trang_thai: ClothingRackVisibility
) {
  await api.patch(`${adminPath}/${id}/visibility`, { trang_thai });
}

export async function moveClothingRackItem(
  id: number,
  direction: ClothingRackDirection
) {
  await api.patch(`${adminPath}/${id}/order`, { direction });
}

export async function deleteClothingRackItem(id: number) {
  await api.delete(`${adminPath}/${id}`);
}

export function getClothingRackError(error: unknown, fallback: string) {
  if (!isAxiosError<{ message?: string }>(error)) return fallback;
  return error.response?.data?.message || fallback;
}

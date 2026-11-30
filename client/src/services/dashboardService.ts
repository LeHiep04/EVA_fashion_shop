import api from "./api";
import type { DashboardStats } from "../types/dashboard";

export async function getDashboardStats(signal?: AbortSignal) {
  const { data } = await api.get<{ success: boolean; data: DashboardStats }>("/dashboard/stats", { signal });
  if (!data?.success || !data.data) throw new Error("Không thể tải thống kê Dashboard.");
  return data.data;
}

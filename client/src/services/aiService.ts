import { publicAuthApi } from "./api";
import type { Product } from "../types/product";

export interface RecommendedProduct extends Pick<Product, "ten_sp" | "gia" | "gia_khuyen_mai"> {
  ma_sp: number | string;
  hinh_anh: string | null;
  url: string;
}

export interface AIChatResponse {
  model: string;
  reply: string;
  products?: RecommendedProduct[];
}

export interface AIChatHistory {
  role: "user" | "model";
  text: string;
}

const sendMessage = async (
  message: string,
  history: AIChatHistory[] = [],
  signal?: AbortSignal,
  credential: string | null = null
): Promise<AIChatResponse> => {
  const response = await publicAuthApi.post<AIChatResponse>("/ai/chat", {
    message,
    history,
  }, { signal, headers: credential ? { Authorization: `Bearer ${credential}` } : {} });

  return response.data;
};

const aiService = {
  sendMessage,
};

export default aiService;

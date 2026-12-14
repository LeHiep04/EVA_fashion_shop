/**
 * [File]: aiService.ts
 * [Khu vực]: Service AI
 * [Mô tả]: Gọi API Chatbot AI (/api/ai/chat) gửi câu hỏi và lịch sử hội thoại
 * [Hàm / Thành phần chính]: sendMessage, response, aiService
 */

import api from "./api";

export interface AIChatResponse {
  model: string;
  reply: string;
}

export interface AIChatHistory {
  role: "user" | "model";
  text: string;
}

const sendMessage = async (
  message: string,
  history: AIChatHistory[] = []
): Promise<AIChatResponse> => {
  const response = await api.post<AIChatResponse>("/ai/chat", {
    message,
    history,
  });

  return response.data;
};

const aiService = {
  sendMessage,
};

export default aiService;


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

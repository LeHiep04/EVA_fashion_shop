
import api from "./api";

export interface AIChatResponse {
  model: string;
  reply: string;
}

const sendMessage = async (message: string): Promise<AIChatResponse> => {
  const response = await api.post<AIChatResponse>("/ai/chat", {
    message,
  });

  return response.data;
};

const aiService = {
  sendMessage,
};

export default aiService;

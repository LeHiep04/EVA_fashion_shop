
import {
  OLLAMA_URL,
  OLLAMA_MODEL,
  EMBEDDING_MODEL,
} from "../config/ollama.js";

import { chatWithAI } from "../services/ai.service.js";

// Kiểm tra trạng thái Ollama
export async function checkAIHealth(req, res) {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`);
    const data = await response.json();

    return res.json({
      connected: response.ok,
      model: OLLAMA_MODEL,
      embeddingModel: EMBEDDING_MODEL,
      availableModels: data.models?.map((m) => m.name) ?? [],
    });
  } catch (error) {
    return res.status(503).json({
      connected: false,
      message: "Khong ket noi duoc Ollama.",
      error: error.message,
    });
  }
}

// Xử lý yêu cầu chat
export async function chat(req, res) {
  try {
    const { message } = req.body;

    if (
      !message ||
      typeof message !== "string" ||
      !message.trim()
    ) {
      return res.status(400).json({
        error: "Vui long nhap cau hoi.",
      });
    }

    const result = await chatWithAI(message.trim());

    return res.json(result);
  } catch (error) {
    console.error("RAG chat error:", error);

    return res.status(500).json({
      error: "Khong the xu ly cau hoi RAG.",
      detail: error.message,
    });
  }
}

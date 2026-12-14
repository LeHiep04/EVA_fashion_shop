/**
 * [File]: ai.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module ai.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: checkAIHealth, response, data, chat, validHistory, normalizedHistory, result
 */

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
    const { message, history = [] } = req.body ?? {};

    if (
      typeof message !== "string" ||
      !message.trim()
    ) {
      return res.status(400).json({
        error: "Vui long nhap cau hoi.",
      });
    }

    if (!Array.isArray(history) || history.length > 10) {
      return res.status(400).json({
        error: "Lich su hoi thoai khong hop le.",
      });
    }

    const validHistory = history.every(
      (item) =>
        item &&
        typeof item === "object" &&
        ["user", "model"].includes(item.role) &&
        typeof item.text === "string" &&
        item.text.trim().length > 0 &&
        item.text.length <= 2000
    );

    if (!validHistory) {
      return res.status(400).json({
        error: "Noi dung lich su hoi thoai khong hop le.",
      });
    }

    const normalizedHistory = history.map((item) => ({
      role: item.role,
      parts: [{ text: item.text.trim() }],
    }));

    const result = await chatWithAI(
      message.trim(),
      normalizedHistory
    );

    return res.json(result);
  } catch (error) {
    console.error("RAG chat error:", error);

    return res.status(500).json({
      error: "Khong the xu ly cau hoi RAG.",
      detail: error.message,
    });
  }
}


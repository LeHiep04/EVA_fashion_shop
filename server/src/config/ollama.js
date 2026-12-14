/**
 * [File]: ollama.js
 * [Khu vực]: Backend Config
 * [Mô tả]: Cấu hình dự phòng kiểm tra AI local (health check)
 * [Hàm / Thành phần chính]: OLLAMA_URL, OLLAMA_MODEL, EMBEDDING_MODEL
 */

export const OLLAMA_URL =
  process.env.OLLAMA_URL || "http://127.0.0.1:11434";

export const OLLAMA_MODEL =
  process.env.OLLAMA_MODEL || "qwen2.5:3b";

export const EMBEDDING_MODEL =
  process.env.EMBEDDING_MODEL || "embeddinggemma:latest";

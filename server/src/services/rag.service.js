/**
 * [File]: rag.service.js
 * [Khu vực]: Backend Service AI
 * [Mô tả]: Tạo vector embedding 768 chiều (Gemini) và truy xuất Top 3 tài liệu liên quan từ Qdrant
 * [Hàm / Thành phần chính]: EMBEDDING_MODEL, VECTOR_SIZE, createEmbedding, response, vector, searchQdrant, detail, data
 */

import { GoogleGenAI } from "@google/genai";

import {
  QDRANT_URL,
  QDRANT_COLLECTION,
} from "../config/qdrant.js";

const EMBEDDING_MODEL =
  process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";

const VECTOR_SIZE = 768;

if (!process.env.GEMINI_API_KEY) {
  throw new Error("Thiếu GEMINI_API_KEY trong Environment Variables");
}

const ai = new GoogleGenAI({
  vertexai: false,
  apiKey: process.env.GEMINI_API_KEY,
});

// Tạo vector câu hỏi bằng Gemini Embedding
async function createEmbedding(question) {
  const response = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: question,
    config: {
      taskType: "RETRIEVAL_QUERY",
      outputDimensionality: VECTOR_SIZE,
    },
  });

  const vector = response.embeddings?.[0]?.values;

  if (
    !vector ||
    vector.length !== VECTOR_SIZE ||
    !vector.every(Number.isFinite)
  ) {
    throw new Error("Gemini embedding khong hop le.");
  }

  return vector;
}

// Tìm tài liệu liên quan trong Qdrant
async function searchQdrant(vector) {
  const response = await fetch(
    `${QDRANT_URL}/collections/${QDRANT_COLLECTION}/points/query`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.QDRANT_API_KEY
          ? { "api-key": process.env.QDRANT_API_KEY }
          : {}),
      },
      body: JSON.stringify({
        query: vector,
        limit: 3,
        with_payload: true,
      }),
    }
  );

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Qdrant loi: ${detail}`);
  }

  const data = await response.json();

  return (data.result?.points ?? []).map((point) => ({
    id: point.id,
    category: point.payload?.category ?? "khac",
    text: point.payload?.text ?? "",
    score: point.score,
  }));
}

// Hàm chính được AI Service sử dụng
export async function retrieveRelevantDocuments(question) {
  const vector = await createEmbedding(question);
  const sources = await searchQdrant(vector);

  const context = sources
    .filter((source) => source.text)
    .map((source, index) => `[Tai lieu ${index + 1}]\n${source.text}`)
    .join("\n\n");

  return {
    context,
    sources,
  };
}

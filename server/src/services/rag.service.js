import { reserveProviderCall } from "./ai-budget.js";
import { boundedText } from "./ai-privacy.js";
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
  httpOptions: { timeout: 10000, retryOptions: { attempts: 1 } },
});

// Tạo vector câu hỏi bằng Gemini Embedding
async function createEmbedding(question) {
  await reserveProviderCall();
  const response = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: question,
    config: {
      abortSignal: AbortSignal.timeout(10000),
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
      signal: AbortSignal.timeout(10000),
      redirect: "error",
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
    throw new Error("Qdrant request failed");
  }

  const data = await response.json();

  return (data.result?.points ?? []).slice(0,3).map((point) => ({
    id: point.id,
    category: point.payload?.category ?? "khac",
    text: boundedText(point.payload?.text, 2000),
    score: point.score,
  }));
}

// Hàm chính được AI Service sử dụng
export async function retrieveRelevantDocuments(question) {
  const totalStart = Date.now();

  // 1. Tạo embedding
  const embeddingStart = Date.now();

  const vector = await createEmbedding(question);

  console.log(
    `[RAG] Gemini Embedding: ${Date.now() - embeddingStart}ms`
  );

  // 2. Tìm kiếm Qdrant
  const qdrantStart = Date.now();

  const sources = await searchQdrant(vector);

  console.log(
    `[RAG] Qdrant: ${Date.now() - qdrantStart}ms`
  );

  // 3. Xây dựng context
  const context = sources
    .filter((source) => source.text)
    .map(
      (source, index) =>
        `[Tai lieu ${index + 1}]\n${source.text}`
    )
    .join("\n\n");

  console.log(
    `[RAG] Tổng thời gian: ${Date.now() - totalStart}ms`
  );

  return {
    context,
    sources,
  };
}

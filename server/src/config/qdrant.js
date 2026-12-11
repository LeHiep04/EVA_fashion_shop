
export const QDRANT_URL = (
  process.env.QDRANT_URL || "http://127.0.0.1:6333"
).replace(/\/+$/, "");

export const QDRANT_COLLECTION =
  process.env.QDRANT_COLLECTION || "fashion_knowledge";

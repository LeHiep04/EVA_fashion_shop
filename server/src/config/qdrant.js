/**
 * [File]: qdrant.js
 * [Khu vực]: Backend Config
 * [Mô tả]: Cấu hình URL, API Key và Collection kết nối Qdrant Cloud Vector DB
 * [Hàm / Thành phần chính]: QDRANT_URL, QDRANT_COLLECTION
 */

export const QDRANT_URL = (
  process.env.QDRANT_URL || "http://127.0.0.1:6333"
).replace(/\/$/, "");

export const QDRANT_COLLECTION =
  process.env.QDRANT_COLLECTION || "fashion_knowledge";

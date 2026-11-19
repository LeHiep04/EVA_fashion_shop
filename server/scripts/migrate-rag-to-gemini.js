
import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const EMBEDDING_MODEL =
  process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";

const QDRANT_URL = (
  process.env.QDRANT_URL || "http://127.0.0.1:6333"
).replace(/\/$/, "");

const OLD_COLLECTION =
  process.env.QDRANT_COLLECTION || "fashion_knowledge";

const NEW_COLLECTION = "fashion_knowledge_gemini";
const VECTOR_SIZE = 768;

if (!GEMINI_API_KEY) {
  throw new Error("Chua cau hinh GEMINI_API_KEY trong file .env");
}

const ai = new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
});

async function qdrantRequest(path, options = {}) {
  const response = await fetch(`${QDRANT_URL}${path}`, options);

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Qdrant loi (${response.status}): ${detail}`);
  }

  return response.json();
}

// Đọc toàn bộ tài liệu từ collection cũ
async function getOldDocuments() {
  const documents = [];
  let offset = undefined;

  do {
    const body = {
      limit: 100,
      with_payload: true,
      with_vector: false,
    };

    if (offset !== undefined && offset !== null) {
      body.offset = offset;
    }

    const data = await qdrantRequest(
      `/collections/${OLD_COLLECTION}/points/scroll`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    );

    const points = data.result?.points ?? [];
    documents.push(...points);
    offset = data.result?.next_page_offset;
  } while (offset !== undefined && offset !== null);

  return documents;
}

// Tạo collection mới nếu chưa tồn tại
async function createNewCollection() {
  const response = await fetch(
    `${QDRANT_URL}/collections/${NEW_COLLECTION}`
  );

  if (response.ok) {
    const data = await response.json();
    const vectors = data.result?.config?.params?.vectors;

    if (
      vectors?.size !== VECTOR_SIZE ||
      vectors?.distance !== "Cosine"
    ) {
      throw new Error(
        "Collection dich da ton tai nhung cau hinh vector khong dung."
      );
    }

    console.log("[QDRANT] Collection dich da ton tai.");
    return;
  }

  if (response.status !== 404) {
    throw new Error(
      `Khong kiem tra duoc collection dich: ${response.status}`
    );
  }

  await qdrantRequest(`/collections/${NEW_COLLECTION}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      vectors: {
        size: VECTOR_SIZE,
        distance: "Cosine",
      },
    }),
  });

  console.log("[QDRANT] Da tao collection moi.");
}

// Tạo embedding cho tài liệu bằng Gemini
async function createDocumentEmbedding(text) {
  const response = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: text,
    config: {
      taskType: "RETRIEVAL_DOCUMENT",
      outputDimensionality: VECTOR_SIZE,
    },
  });

  const vector = response.embeddings?.[0]?.values;

  if (
    !vector ||
    vector.length !== VECTOR_SIZE ||
    !vector.every(Number.isFinite)
  ) {
    throw new Error("Gemini tra ve vector khong hop le.");
  }

  return vector;
}

// Chuyển dữ liệu
async function migrate() {
  console.log("=== BAT DAU CHUYEN RAG SANG GEMINI ===");

  const documents = await getOldDocuments();

  if (!documents.length) {
    throw new Error("Collection cu khong co tai lieu nao.");
  }

  console.log(`[MIGRATE] Tim thay ${documents.length} tai lieu.`);

  await createNewCollection();

  const newPoints = [];

  for (const document of documents) {
    const text = document.payload?.text;

    if (!text) {
      console.log(`[SKIP] Tai lieu ${document.id} khong co text.`);
      continue;
    }

    console.log(`[GEMINI] Dang tao embedding cho ID ${document.id}...`);

    const vector = await createDocumentEmbedding(text);

    newPoints.push({
      id: document.id,
      vector,
      payload: document.payload,
    });

    console.log(`[GEMINI] Hoan tat ID ${document.id}.`);
  }

  if (!newPoints.length) {
    throw new Error("Khong co tai lieu hop le de chuyen doi.");
  }

  await qdrantRequest(
    `/collections/${NEW_COLLECTION}/points?wait=true`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        points: newPoints,
      }),
    }
  );

  const result = await qdrantRequest(
    `/collections/${NEW_COLLECTION}`
  );

  console.log("=== CHUYEN DOI THANH CONG ===");
  console.log("Collection:", NEW_COLLECTION);
  console.log("So tai lieu da chuyen:", newPoints.length);
  console.log(
    "Vector size:",
    result.result?.config?.params?.vectors?.size
  );
}

migrate().catch((error) => {
  console.error("[MIGRATE ERROR]", error);
  process.exitCode = 1;
});

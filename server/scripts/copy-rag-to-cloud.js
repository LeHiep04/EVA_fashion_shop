
import "dotenv/config";

const SOURCE_URL = "http://127.0.0.1:6333";
const SOURCE_COLLECTION = "fashion_knowledge_gemini";

const TARGET_URL = process.env.QDRANT_CLOUD_URL?.replace(/\/$/, "");
const API_KEY = process.env.QDRANT_CLOUD_API_KEY;

const COLLECTION = "fashion_knowledge_gemini";
const VECTOR_SIZE = 768;

if (!TARGET_URL || !API_KEY) {
  throw new Error("Thiếu cấu hình Qdrant Cloud trong .env");
}

async function request(baseUrl, path, options = {}, key) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(key ? { "api-key": key } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Qdrant ${response.status}: ${detail}`);
  }

  return response.json();
}

function getVectorSize(info) {
  const vectors = info.result?.config?.params?.vectors;

  return vectors?.size ?? vectors?.[""]?.size;
}

async function main() {
  console.log("=== COPY EVA RAG TO CLOUD ===");

  const source = await request(
    SOURCE_URL,
    `/collections/${SOURCE_COLLECTION}`
  );

  const target = await request(
    TARGET_URL,
    `/collections/${COLLECTION}`,
    {},
    API_KEY
  );

  if (
    getVectorSize(source) !== VECTOR_SIZE ||
    getVectorSize(target) !== VECTOR_SIZE
  ) {
    throw new Error("Kích thước vector không khớp 768.");
  }

  let offset = null;
  let total = 0;

  do {
    const body = {
      limit: 50,
      with_payload: true,
      with_vector: true,
    };

    if (offset !== null) {
      body.offset = offset;
    }

    const result = await request(
      SOURCE_URL,
      `/collections/${SOURCE_COLLECTION}/points/scroll`,
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    );

    const points = result.result?.points ?? [];

    if (points.length > 0) {
      const copiedPoints = points.map((point) => {
        const vector = Array.isArray(point.vector)
          ? point.vector
          : point.vector?.[""];

        if (!Array.isArray(vector) || vector.length !== VECTOR_SIZE) {
          throw new Error(
            `Vector của tài liệu ${point.id} không hợp lệ.`
          );
        }

        return {
        id: point.id,
        vector: { "": vector },
        payload: point.payload ?? {},
        };
      });

      await request(
        TARGET_URL,
        `/collections/${COLLECTION}/points?wait=true`,
        {
          method: "PUT",
          body: JSON.stringify({
            points: copiedPoints,
          }),
        },
        API_KEY
      );

      total += copiedPoints.length;
      console.log(`Đã sao chép ${total} tài liệu.`);
    }

    offset = result.result?.next_page_offset ?? null;
  } while (offset !== null);

  console.log("=== HOÀN THÀNH ===");
  console.log("Tổng số tài liệu đã sao chép:", total);
}

main().catch((error) => {
  console.error("[COPY ERROR]", error);
  process.exitCode = 1;
});

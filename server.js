
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const PORT = process.env.PORT || 3000;
const OLLAMA_URL =
  process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const OLLAMA_MODEL =
  process.env.OLLAMA_MODEL || "qwen2.5:3b";
const EMBEDDING_MODEL = "embeddinggemma:latest";
const QDRANT_URL = "http://127.0.0.1:6333";
const QDRANT_COLLECTION = "fashion_knowledge";

// Ket noi MySQL
const db = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "fashion_shop",
  waitForConnections: true,
  connectionLimit: 5,
});

// Kiem tra backend
app.get("/", (req, res) => {
  res.json({
    message: "Fashion AI Backend is running!",
  });
});

// Kiem tra Ollama va cac model
app.get("/api/ai/health", async (req, res) => {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`);
    const data = await response.json();

    res.json({
      connected: response.ok,
      model: OLLAMA_MODEL,
      embeddingModel: EMBEDDING_MODEL,
      availableModels: data.models?.map((m) => m.name) ?? [],
    });
  } catch (error) {
    res.status(503).json({
      connected: false,
      message: "Khong ket noi duoc Ollama.",
      error: error.message,
    });
  }
});

// Chatbot RAG
app.post("/api/ai/chat", async (req, res) => {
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

    const question = message.trim();

    // Lay san pham that tu MySQL
    const [products] = await db.query(`
      SELECT
        ma_sp,
        ten_sp,
        mo_ta,
        gia,
        gia_khuyen_mai,
        trang_thai,
        luot_ban
      FROM san_pham
      WHERE trang_thai <> 'HIDDEN'
      ORDER BY luot_ban DESC, ngay_tao DESC
      LIMIT 5
    `);

    const productContext = products.length
      ? products.map((p) => `
        Ma san pham: ${p.ma_sp}
        Ten: ${p.ten_sp}
        Mo ta: ${p.mo_ta || "Chua co mo ta"}
        Gia goc: ${p.gia} VND
        Gia khuyen mai: ${
          p.gia_khuyen_mai ?? "Khong co"
        }
        Trang thai: ${p.trang_thai}
        Luot ban: ${p.luot_ban}
      `).join("\n")
      : "Chua co san pham trong database.";

    // 1. Tao embedding cho cau hoi bang CPU
    const embeddingResponse = await fetch(
      `${OLLAMA_URL}/api/embed`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: EMBEDDING_MODEL,
          input: question,
          options: { num_gpu: 0 },
        }),
      }
    );

    if (!embeddingResponse.ok) {
      const detail = await embeddingResponse.text();
      throw new Error(`Embedding loi: ${detail}`);
    }

    const embeddingData = await embeddingResponse.json();
    const queryVector = embeddingData.embeddings?.[0];

    if (!queryVector || queryVector.length !== 768) {
      throw new Error("Vector embedding khong hop le.");
    }

    // 2. Tim tai lieu lien quan trong Qdrant
    const searchResponse = await fetch(
      `${QDRANT_URL}/collections/${QDRANT_COLLECTION}/points/query`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: queryVector,
          limit: 3,
          with_payload: true,
        }),
      }
    );

    if (!searchResponse.ok) {
      const detail = await searchResponse.text();
      throw new Error(`Qdrant loi: ${detail}`);
    }

    const searchData = await searchResponse.json();
    const points = searchData.result?.points ?? [];

    // Chi lay noi dung tai lieu da truy xuat
    const sources = points.map((point) => ({
      id: point.id,
      category: point.payload?.category ?? "khac",
      text: point.payload?.text ?? "",
      score: point.score,
    }));

    const context = sources
      .filter((source) => source.text)
      .map(
        (source, index) =>
          `[Tai lieu ${index + 1}]\n${source.text}`
      )
      .join("\n\n");

    // 3. Dua cau hoi va ngu canh vao Qwen
    const systemPrompt = `
Ban la tro ly tu van thoi trang cua cua hang.

Quy tac:
- Tra loi bang tieng Viet, than thien, de hieu.
- Uu tien su dung thong tin trong tai lieu tham khao.
- Khong khang dinh thong tin ngoai tai lieu la su that cua cua hang.
- Neu tai lieu khong co cau tra loi, hay noi ro rang.
- Co the dua ra kien thuc thoi trang pho thong, nhung phai phan biet
  ro voi chinh sach hoac thong tin rieng cua cua hang.
- Khong tu tao gia, ton kho, kich thuoc hoac chinh sach cua cua hang.

Tai lieu tham khao tu RAG:
${context || "Khong tim thay tai lieu tham khao phu hop."}

Danh sach san pham lay truc tiep tu MySQL:
${productContext}

Quy tac tu van san pham:
- Chi su dung ten, gia va trang thai co trong du lieu MySQL.
- Neu gia khuyen mai la null thi khong duoc tu tao gia khuyen mai.
- Khong tu suy doan so luong ton kho tu trang thai san pham.
- Neu khong co san pham phu hop, hay noi ro rang.
- Phan biet thong tin san pham tu MySQL voi kien thuc phoi do tu RAG.
`.trim();

    const chatResponse = await fetch(
      `${OLLAMA_URL}/api/chat`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: OLLAMA_MODEL,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: question },
          ],
          stream: false,
          options: {
            num_ctx: 2048,
            num_gpu: 0,
          },
        }),
      }
    );

    if (!chatResponse.ok) {
      const detail = await chatResponse.text();
      throw new Error(`Qwen loi: ${detail}`);
    }

    const chatData = await chatResponse.json();

    // 4. Tra ket qua ve frontend
    res.json({
      model: OLLAMA_MODEL,
      reply: chatData.message?.content ?? "",
      sources: sources.map((source) => ({
        id: source.id,
        category: source.category,
        text: source.text,
        score: source.score,
      })),
      rag: true,
    });
  } catch (error) {
    console.error("RAG chat error:", error);

    res.status(500).json({
      error: "Khong the xu ly cau hoi RAG.",
      detail: error.message,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Backend running: http://localhost:${PORT}`);
});

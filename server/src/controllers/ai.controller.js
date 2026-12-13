import { chatWithAI } from "../services/ai.service.js";
import { redactAI } from "../services/ai-privacy.js";
export function checkAIHealth(req,res) { return res.json({status:"ready"}); }
export async function chat(req,res) {
  try {
    const {message,history=[]} = req.body ?? {};
    if (typeof message !== "string" || !message.trim() || message.length>1000 || !Array.isArray(history) || history.length>10 || !history.every(x=>x && ["user","model"].includes(x.role) && typeof x.text === "string" && x.text.trim() && x.text.length<=2000)) {
      return res.status(400).json({error:"Câu hỏi hoặc lịch sử vượt giới hạn."});
    }
    const normalized = history.map(x=>({role:x.role,parts:[{text:redactAI(x.text.trim())}]}));
    const result = await chatWithAI(redactAI(message.trim()),normalized);
    return res.json({model:result.model,reply:redactAI(result.reply),products:result.products,rag:result.rag});
  } catch(error) {
    if (error.code === "AI_DAILY_LIMIT") return res.set("Retry-After",String(error.retryAfter)).status(429).json({code:error.code,error:"EVA AI đã hết lượt hôm nay."});
    if (error.code === "AI_INPUT_LIMIT") return res.status(400).json({code:error.code,error:"Nội dung tư vấn quá dài. Hãy hỏi cụ thể hơn."});
    console.error("[AI] Request failed");
    return res.status(503).json({error:"EVA AI tạm thời không khả dụng."});
  } finally { res.locals.releaseAI?.(); }
}

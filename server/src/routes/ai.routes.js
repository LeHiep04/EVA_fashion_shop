import express from "express";
import { checkAIHealth, chat } from "../controllers/ai.controller.js";
import { aiIngress, aiIdentity } from "../middlewares/ai-rate-limit.js";
const router = express.Router();
router.get("/health", aiIngress, checkAIHealth);
router.post("/chat", aiIngress, express.json({limit:"64kb"}), aiIdentity, chat);
router.use((error,req,res,next)=>{
  if (res.headersSent) return next(error);
  res.locals.releaseAI?.();
  return res.status(error.status===413?413:400).json({error:"Yêu cầu chatbot không hợp lệ."});
});
export default router;

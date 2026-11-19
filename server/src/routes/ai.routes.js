
import express from "express";

import {
  checkAIHealth,
  chat,
} from "../controllers/ai.controller.js";

const router = express.Router();

router.get("/health", checkAIHealth);
router.post("/chat", chat);

export default router;

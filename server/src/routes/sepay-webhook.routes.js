import express from "express";
import { readSepayProfile } from "../config/sepay.js";
import { parseSepayTransaction, verifySepaySignature } from "../utils/sepay-webhook.js";
import { recordSepayTransaction } from "../services/sepay-webhook.service.js";
import { ShippingAddressError } from "../utils/shipping-address-error.js";

const router = express.Router();
router.post("/webhook", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*"?utf-8"?)?$/i.test(req.get("Content-Type") ?? "")
      || (req.get("Content-Encoding") ?? "identity").toLowerCase() !== "identity") {
    return res.status(415).json({ success: false, code: "UNSUPPORTED_MEDIA_TYPE" });
  }
  next();
}, express.raw({ type: "application/json", inflate: false, limit: "64kb" }), async (req, res) => {
  const secret = process.env.SEPAY_WEBHOOK_SECRET;
  const profile = readSepayProfile();
  if (process.env.SEPAY_WEBHOOK_ENABLED !== "true" || !secret?.trim() || !profile) {
    return res.status(503).json({ success: false, code: "SEPAY_UNAVAILABLE" });
  }
  try {
    verifySepaySignature(req.body, req.get("X-SePay-Timestamp"), req.get("X-SePay-Signature"), secret);
    const transaction = parseSepayTransaction(req.body);
    await recordSepayTransaction(profile, transaction);
    return res.status(200).json({ success: true });
  } catch (error) {
    if (error instanceof ShippingAddressError) return res.status(error.status).json({ success: false, code: error.code });
    return res.status(503).json({ success: false, code: "SEPAY_UNAVAILABLE" });
  }
});
router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status === 413 ? 413 : error.status === 415 ? 415 : 400;
  return res.status(status).json({ success: false, code: status === 413 ? "PAYLOAD_TOO_LARGE" : status === 415 ? "UNSUPPORTED_MEDIA_TYPE" : "SEPAY_PAYLOAD_INVALID" });
});

export default router;

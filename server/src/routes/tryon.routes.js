import express from "express";
import { authenticateToken, authorizeRoles } from "../middlewares/auth.middleware.js";
import { handleVirtualTryOn } from "../controllers/tryon.controller.js";
import { readTryOnQuota } from "../services/tryon-quota.service.js";
import { deleteTryOnHistory, listTryOnHistory, readTryOnHistory, readTryOnHistoryImage, readTryOnJob } from "../services/tryon-history.js";
import { sendTryOnError, tryOnErrorHandler } from "../utils/tryon-error.js";
import { readTryOnConfig } from "../config/tryon.js";

const router = express.Router();
const asyncRoute = work => (req,res,next) => Promise.resolve().then(() => work(req,res)).catch(next);
const ok = (res,data) => res.json({ success:true,data });
router.use(authenticateToken, authorizeRoles("CUSTOMER"));
router.get("/quota", asyncRoute(async (req, res) => {
  if (Object.keys(req.query).length) return sendTryOnError(res, "TRYON_REQUEST_INVALID");
  const enabled = Boolean(req.app.locals.tryOnRuntime) && /^[a-f0-9]{64}$/i.test(process.env.TRYON_FINGERPRINT_SECRET ?? "");
  const config = readTryOnConfig();
  const quota = await readTryOnQuota(req.user.ma_tk,undefined,enabled);
  return ok(res,enabled && config.state === "validation-only" ? { ...quota, consentVersion: config.consentVersion } : quota);
}));
router.post("/", asyncRoute(handleVirtualTryOn));
router.get("/requests/by-key", asyncRoute(async (req,res) => ok(res,await readTryOnJob(req.user.ma_tk,req.get("idempotency-key"),true))));
router.get("/requests/:id", asyncRoute(async (req,res) => ok(res,await readTryOnJob(req.user.ma_tk,req.params.id))));
router.get("/history", asyncRoute(async (req,res) => ok(res,await listTryOnHistory(req.user.ma_tk,req.query))));
router.get("/history/:id", asyncRoute(async (req,res) => ok(res,await readTryOnHistory(req.user.ma_tk,req.params.id))));
router.get("/history/:id/image", asyncRoute(async (req,res) => {
  if (Object.keys(req.query).some(key => key !== "download") || (req.query.download !== undefined && req.query.download !== "1")) {
    return sendTryOnError(res,"TRYON_REQUEST_INVALID");
  }
  const { data,mime } = await readTryOnHistoryImage(req.user.ma_tk,req.params.id,req.app.locals.tryOnRuntime?.storage);
  res.set("X-Content-Type-Options","nosniff");
  res.set("Content-Disposition",`${req.query.download === "1" ? "attachment" : "inline"}; filename="try-on.jpg"`);
  return res.type(mime).send(data);
}));
router.delete("/history/:id", asyncRoute(async (req,res) => {
  const pending = await deleteTryOnHistory(req.user.ma_tk,req.params.id);
  if (!pending) return res.sendStatus(204);
  return res.status(202).json({success:true,data:{id:req.params.id,imageState:"DELETE_PENDING"}});
}));
router.use((_req, res) => sendTryOnError(res, "TRYON_ROUTE_NOT_FOUND"));
router.use(tryOnErrorHandler);

export default router;

import { verifyAuthSession } from "../services/auth-session.js";
import { limits } from "../config/ai-security.js";
const buckets = new Map();
const active = new Set();
let minute = -1;
function consume(keys) {
  const now = Math.floor(Date.now()/60000);
  if (now !== minute) { buckets.clear(); minute = now; }
  if (keys.some(([key, max]) => (buckets.get(key) ?? 0) >= max)) return false;
  for (const [key] of keys) buckets.set(key, (buckets.get(key) ?? 0)+1);
  return true;
}
function reject(res, seconds=60) {
  return res.set("Retry-After", String(seconds)).status(429).json({code:"AI_RATE_LIMIT", error:"Bạn gửi quá nhiều yêu cầu. Vui lòng thử lại sau."});
}
// Before auth and JSON: bound IP and overall requests, including invalid tokens.
export function aiIngress(req,res,next) {
  res.set("Cache-Control", "private, no-store").vary("Authorization");
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (!consume([["all",limits.total],[`ip:${ip}`, Math.max(limits.guest,limits.customer)*2]])) return reject(res);
  next();
}
export async function aiIdentity(req,res,next) {
  const auth = req.headers.authorization;
  if (auth !== undefined) {
    if (!auth.startsWith("Bearer ")) return res.status(401).json({error:"Phiên đăng nhập không hợp lệ."});
    try { req.user = await verifyAuthSession(auth.slice(7)); }
    catch { return res.status(503).json({error:"Không thể kiểm tra phiên đăng nhập."}); }
    if (!req.user) return res.status(401).json({error:"Phiên đăng nhập không hợp lệ."});
  }
  const key = req.user ? `account:${req.user.ma_tk}` : `guest:${req.ip || req.socket.remoteAddress || "unknown"}`;
  if (!consume([[key,req.user ? limits.customer : limits.guest]])) return reject(res);
  if (active.size >= limits.concurrent || active.has(key)) return reject(res, 5);
  active.add(key);
  // Release only when the actual handler settles, not when client disconnects.
  res.locals.releaseAI = () => active.delete(key);
  next();
}

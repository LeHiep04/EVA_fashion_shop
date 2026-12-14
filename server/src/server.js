import "dotenv/config";
import app from "./app.js";
import db from "./config/database.js";
import { startPaymentExpiryWorker } from "./services/payment-expiry.service.js";
import { createConfiguredTryOnRuntime, startTryOnWorker } from "./services/tryon-runtime.js";
import { adminMfaConfig } from "./config/admin-mfa.js";
import { cleanupAdminMfa } from "./services/admin-mfa.service.js";

const PORT = process.env.PORT || 3000;

const stopExpiry = startPaymentExpiryWorker();
app.locals.tryOnRuntime = await createConfiguredTryOnRuntime().catch(() => {
  console.warn("TRYON_RUNTIME_UNAVAILABLE");
  return null;
});
const stopTryOn = startTryOnWorker(app.locals.tryOnRuntime);
let mfaCleanup;
const mfaTimer = adminMfaConfig.enabled ? setInterval(() => {
  if (mfaCleanup) return;
  mfaCleanup = cleanupAdminMfa().catch(() => console.warn("ADMIN_MFA_CLEANUP_UNAVAILABLE"))
    .finally(() => { mfaCleanup = undefined; });
}, 60_000) : undefined;
mfaTimer?.unref();
const server = app.listen(PORT, () => {
  console.log(`Backend running: http://localhost:${PORT}`);
});

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(mfaTimer);
  const closed = new Promise(resolve => server.close(resolve));
  await Promise.all([stopExpiry(), stopTryOn(), closed, mfaCleanup]);
  await db.end();
}

process.once("SIGTERM", () => void shutdown());
process.once("SIGINT", () => void shutdown());

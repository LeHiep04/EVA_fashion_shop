import "dotenv/config";
import app from "./app.js";
import db from "./config/database.js";
import { startPaymentExpiryWorker } from "./services/payment-expiry.service.js";
import { createLocalTryOnRuntime, startTryOnWorker } from "./services/tryon-runtime.js";

const PORT = process.env.PORT || 3000;

const stopExpiry = startPaymentExpiryWorker();
app.locals.tryOnRuntime = await createLocalTryOnRuntime().catch(() => {
  console.warn("TRYON_RUNTIME_UNAVAILABLE");
  return null;
});
const stopTryOn = startTryOnWorker(app.locals.tryOnRuntime);
const server = app.listen(PORT, () => {
  console.log(`Backend running: http://localhost:${PORT}`);
});

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  const closed = new Promise(resolve => server.close(resolve));
  await Promise.all([stopExpiry(), stopTryOn(), closed]);
  await db.end();
}

process.once("SIGTERM", () => void shutdown());
process.once("SIGINT", () => void shutdown());

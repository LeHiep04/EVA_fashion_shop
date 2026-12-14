
import express from "express";
import cors from "cors";

import aiRoutes from "./routes/ai.routes.js";
import authRoutes from "./routes/auth.routes.js";
import productRoutes from "./routes/product.routes.js";
import clothingRackRoutes from "./routes/clothing-rack.routes.js";
import bannerRoutes from "./routes/banner.routes.js";
import storeSettingsRoutes from "./routes/store-settings.routes.js";
import categoryRoutes from "./routes/category.routes.js";
import inventoryRoutes from "./routes/inventory.routes.js";
import orderRoutes from "./routes/order.routes.js";
import customerRoutes from "./routes/customer.routes.js";
import checkoutRoutes from "./routes/checkout.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import tryOnRoutes from "./routes/tryon.routes.js";
import sepayWebhookRoutes from "./routes/sepay-webhook.routes.js";
import adminSepayRoutes from "./routes/admin-sepay.routes.js";
import voucherRoutes from "./routes/voucher.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";
import { readAuthRateConfig } from "./config/auth-rate-limit.js";
import { customerSessionConfig } from "./config/customer-session.js";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const { trustedProxies } = readAuthRateConfig();
app.set("trust proxy", trustedProxies.length ? trustedProxies : false);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(
  "/uploads",
  express.static(path.resolve(__dirname, "../uploads"))
);

const allowedOrigins = customerSessionConfig.production
  ? ["https://eva-fashion-shop.vercel.app"]
  : [
      "http://localhost:5173",
      "http://localhost:5174",
      "http://localhost:5176",
      "http://127.0.0.1:5173",
      "http://127.0.0.1:5174",
      "http://127.0.0.1:5176",
      "https://eva-fashion-shop.vercel.app",
    ];

app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  res.set("CDN-Cache-Control", "no-store");
  res.set("Vercel-CDN-Cache-Control", "no-store");
  next();
});

app.use("/api/payment/sepay", sepayWebhookRoutes);

app.use((req, res, next) => {
  // Match the raw path before CORS, route parameter decoding or body parsing.
  if (/^\/api\/orders\/[^/]+\/shipments(?:\/|$)/i.test(req.path)) {
    res.locals.shipmentEndpoint = true;
    res.set("Cache-Control", "no-store");
  }
  if (/^\/api\/payment(?:\/|$)/i.test(req.path)) {
    res.locals.paymentEndpoint = true;
    res.set("Cache-Control", "private, no-store").vary("Authorization");
  }
  if (/^\/api\/try-on(?:\/|$)/i.test(req.path)) {
    res.locals.tryOnEndpoint = true;
    res.set("Cache-Control", "private, no-store").vary("Authorization");
  }
  next();
});

app.use("/api/auth", (req, res, next) => {
  res.vary("Origin");
  if (customerSessionConfig.origins.has(req.get("Origin"))) res.set("Access-Control-Allow-Credentials","true");
  next();
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }

    if (allowedOrigins.includes(origin) || customerSessionConfig.origins.has(origin)) {
        return callback(null, true);
      }

      callback(Object.assign(new Error("Không cho phép truy cập từ domain này."), { status: 403 }));
    },
  })
);

app.use("/api/try-on", tryOnRoutes);
app.use("/api/auth", authRoutes);

app.use("/api/ai", aiRoutes);

const parseJson = express.json({ limit: "1mb" });
app.use((req, res, next) => {
  return res.locals.shipmentEndpoint ? next() : parseJson(req, res, next);
});

app.get("/", (req, res) => {
  res.json({
    message: "Fashion AI Backend is running!",
  });
});

// API AI và chatbot


// API sản phẩm
app.use("/api/products", productRoutes);
app.use("/api/clothing-rack", clothingRackRoutes);
app.use("/api/banners", bannerRoutes);
app.use("/api/store-settings", storeSettingsRoutes);

// API danh mục
app.use("/api/categories", categoryRoutes);

// API tồn kho
app.use("/api/inventory", inventoryRoutes);

// API đơn hàng
app.use("/api/orders", orderRoutes);

// API khách hàng
app.use("/api/customers", customerRoutes);
app.use("/api/dashboard", dashboardRoutes);

// API đặt hàng dành cho khách hàng
app.use("/api/checkout", checkoutRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/admin/payments/sepay", adminSepayRoutes);
app.use("/api/vouchers", voucherRoutes);

// Xử lý lỗi chung
app.use(errorMiddleware);

export default app;

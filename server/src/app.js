/**
 * [File]: app.js
 * [Khu vực]: Backend Core
 * [Mô tả]: Cấu hình Express pipeline: Security Headers, CORS, JSON limit, Rate Limiter, 16 Routes và errorMiddleware
 * [Hàm / Thành phần chính]: __filename, __dirname, envOrigins, allowedOrigins, normalizedOrigin, isEvaVercelDeployment, authLimiter, aiChatLimiter
 */

import express from "express";
import cors from "cors";

import aiRoutes from "./routes/ai.routes.js";
import authRoutes from "./routes/auth.routes.js";
import productRoutes from "./routes/product.routes.js";
import categoryRoutes from "./routes/category.routes.js";
import inventoryRoutes from "./routes/inventory.routes.js";
import orderRoutes from "./routes/order.routes.js";
import customerRoutes from "./routes/customer.routes.js";
import checkoutRoutes from "./routes/checkout.routes.js";
import shippingRoutes from "./routes/shipping.routes.js";
import voucherRoutes from "./routes/voucher.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import bannerRoutes from "./routes/banner.routes.js";
import settingsRoutes from "./routes/settings.routes.js";
import clothingRackRoutes from "./routes/clothing-rack.routes.js";
import tryonRoutes from "./routes/tryon.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";
import { createRateLimiter } from "./middlewares/rate-limit.middleware.js";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
app.disable("x-powered-by");

// Thiết lập các HTTP security header cơ bản
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  next();
});
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(
  "/uploads",
  express.static(path.resolve(__dirname, "../uploads"))
);

const envOrigins = [
  ...(process.env.CLIENT_URL ? [process.env.CLIENT_URL] : []),
  ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(",") : []),
]
  .map((item) => item.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5176",
  "https://eva-fashion-shop.vercel.app",
  "https://eva-fashion-shop-ten.vercel.app",
  ...envOrigins,
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }

      const normalizedOrigin = origin.replace(/\/+$/, "");

      if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }

      const isEvaVercelDeployment =
        /^https:\/\/eva-fashion-shop(?:-[a-z0-9-]+)*\.vercel\.app$/.test(
          normalizedOrigin
        );

      if (isEvaVercelDeployment) {
        return callback(null, true);
      }

      callback(new Error("Không cho phép truy cập từ domain này."));
    },
  })
);

app.use(express.json({ limit: "1mb" }));

app.get("/", (req, res) => {
  res.json({
    message: "Fashion AI Backend is running!",
  });
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau ít phút.",
});
const aiChatLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 40,
  message: "Bạn gửi tin nhắn quá nhanh. Vui lòng chờ một lát rồi thử lại.",
});
const tryOnLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 20,
  message: "Bạn gửi yêu cầu thử đồ quá nhanh. Vui lòng thử lại sau ít phút.",
});

// API AI và chatbot
app.use("/api/ai/chat", aiChatLimiter);
app.use("/api/ai", aiRoutes);

// API xác thực tài khoản
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/google", authLimiter);
app.use("/api/auth", authRoutes);

// API sản phẩm
app.use("/api/products", productRoutes);

// API danh mục
app.use("/api/categories", categoryRoutes);

// API tồn kho
app.use("/api/inventory", inventoryRoutes);

// API đơn hàng
app.use("/api/orders", orderRoutes);

// API khách hàng
app.use("/api/customers", customerRoutes);

// API đặt hàng dành cho khách hàng
app.use("/api/checkout", checkoutRoutes);

// API vận chuyển Giao Hàng Nhanh (GHN)
app.use("/api/shipping", shippingRoutes);

// API chương trình Sale và Mã giảm giá Voucher
app.use("/api/vouchers", voucherRoutes);

// API Dashboard, Banner, Cài đặt & Clothing Rack
app.use("/api", dashboardRoutes);
app.use("/api", bannerRoutes);
app.use("/api", settingsRoutes);
app.use("/api", clothingRackRoutes);

// API Thử quần áo ảo (Fal.ai Virtual Try-On)
app.use("/api/try-on", tryOnLimiter, tryonRoutes);

// API Thanh toán SePay (VietQR & Webhook)
app.use("/api/payment", paymentRoutes);

// Xử lý lỗi chung
app.use(errorMiddleware);

export default app;

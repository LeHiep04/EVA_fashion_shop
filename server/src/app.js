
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
import { errorMiddleware } from "./middlewares/error.middleware.js";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(
  "/uploads",
  express.static(path.resolve(__dirname, "../uploads"))
);

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5176",
  "https://eva-fashion-shop.vercel.app",
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Cho phép request không có Origin
      if (!origin) {
        return callback(null, true);
      }

      // Cho phép các domain đã khai báo
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      // Cho phép deployment preview của chính dự án EVA
      const isEvaVercelDeployment =
        /^https:\/\/eva-fashion-shop-[a-z0-9-]+-lehiep04\.vercel\.app$/.test(
          origin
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

// API AI và chatbot
app.use("/api/ai", aiRoutes);

// API xác thực tài khoản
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

// Xử lý lỗi chung
app.use(errorMiddleware);

export default app;

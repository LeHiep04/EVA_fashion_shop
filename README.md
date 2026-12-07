# EVA Fashion Shop — Hệ thống Thương mại Điện tử Thời trang tích hợp AI

## 1. Giới thiệu dự án

**EVA Fashion Shop** là hệ thống bán hàng thời trang trực tuyến (Full-stack Web Application) hỗ trợ đầy đủ quy trình mua sắm, quản trị cửa hàng và các tính năng AI:

- **Khách hàng:** Duyệt & lọc sản phẩm đa tiêu chí, chọn biến thể màu sắc/kích thước, phóng to ảnh sản phẩm, xem bảng size tư vấn (quần áo, nón, dép), sổ địa chỉ tích hợp bản đồ & tính phí vận chuyển Giao Hàng Nhanh (GHN), đặt hàng COD hoặc thanh toán chuyển khoản VietQR tự động đối soát qua SePay Webhook, theo dõi đơn hàng & tự hủy đơn (kèm thông tin hoàn tiền), Chatbot tư vấn AI (RAG), và Thử đồ ảo bằng AI (Virtual Try-On).
- **Quản trị viên (Admin):** Dashboard thống kê doanh thu/đơn hàng, quản lý sản phẩm & tự sinh biến thể/SKU, quản lý tồn kho, danh mục, voucher & Flash Sale, quản lý đơn hàng & xác nhận hoàn tiền thủ công (`REFUNDED`), quản lý khách hàng, Banner, Clothing Rack và Cài đặt cửa hàng.

---

## 2. Công nghệ sử dụng

- **Frontend:** React 19, TypeScript, Vite, React Router DOM, Axios, Lucide React, Leaflet (bản đồ chọn địa chỉ), `@react-oauth/google`.
- **Backend:** Node.js (ESM), Express, `mysql2` (Connection Pool + ACID Transactions), `jsonwebtoken` (JWT), `bcrypt`, `multer`.
- **Database:** MySQL 8 (30 bảng chuẩn hóa trong `dtb_fashion.sql`).
- **Dịch vụ bên thứ ba:**
  - **Cloudinary:** Lưu trữ ảnh sản phẩm, avatar, banner, logo, kết quả thử đồ.
  - **Giao Hàng Nhanh (GHN):** Lấy danh mục Tỉnh/Quận/Phường, tính phí ship và theo dõi vận đơn.
  - **SePay:** Tạo mã VietQR và nhận Webhook đối soát thanh toán tự động.
  - **Google Gemini & Qdrant Cloud:** Chatbot tư vấn thời trang & kích thước theo kiến trúc RAG.
  - **Fal.ai (`fal-ai/fashn/tryon/v1.6`):** Thử đồ ảo trực tiếp trên ảnh người dùng.
  - **Google OAuth 2.0:** Đăng nhập nhanh bằng tài khoản Google.

---

## 3. Cấu trúc thư mục

```text
EVA_fashion_shop-main/
├── client/                     # Frontend React + TypeScript + Vite
│   ├── public/                 # Tài nguyên tĩnh (ảnh local fallback, ...)
│   ├── src/
│   │   ├── admin/              # Giao diện & trang quản trị Admin
│   │   ├── components/         # Component dùng chung (layout, home, tryon, order, ...)
│   │   ├── contexts/           # AuthContext, CartContext, StoreSettingsContext
│   │   ├── pages/              # Các trang khách hàng (Home, Products, Checkout, ...)
│   │   ├── services/           # Gọi REST API tới Backend
│   │   └── types/              # Định nghĩa kiểu TypeScript
│   ├── .env.example            # Mẫu biến môi trường Frontend
│   └── package.json
├── server/                     # Backend Node.js + Express
│   ├── scripts/                # Script khởi tạo/đồng bộ dữ liệu (RAG, Cloudinary, ...)
│   ├── src/
│   │   ├── config/             # Kết nối MySQL, Cloudinary
│   │   ├── controllers/        # Xử lý HTTP request/response
│   │   ├── middlewares/        # Auth JWT, phân quyền, upload multer, rate-limit, error
│   │   ├── routes/             # Định tuyến API (/api/*)
│   │   ├── services/           # Nghiệp vụ (checkout, sepay, ghn, ai, tryon, ...)
│   │   └── utils/              # Hàm dùng chung
│   ├── .env.example            # Mẫu biến môi trường Backend
│   └── package.json
└── .gitignore
```

---

## 4. Hướng dẫn cài đặt Frontend

```bash
cd client
npm install
```

---

## 5. Hướng dẫn cài đặt Backend

```bash
cd server
npm install
```

---

## 6. Hướng dẫn cấu hình Database

1. Cài đặt **MySQL 8** (hoặc MySQL tương thích).
2. Import file SQL cấu trúc 30 bảng (`dtb_fashion.sql` ở thư mục gốc workspace) vào MySQL để tạo database `fashion_shop` cùng dữ liệu nền mặc định (màu sắc, kích thước, danh mục, banner, clothing rack, store settings).
3. Nếu cần tạo tài khoản Admin ban đầu, có thể cấu hình `ADMIN_INIT_EMAIL` và `ADMIN_INIT_PASSWORD` trong `server/.env` rồi chạy script khởi tạo hoặc tạo trực tiếp trong bảng `tai_khoan` với mật khẩu đã hash bằng `bcrypt`.

---

## 7. Hướng dẫn tạo file `.env`

**Tuyệt đối không commit file `.env` thật lên Git.** Chỉ sao chép từ file `.env.example`:

- **Backend:** sao chép `server/.env.example` thành `server/.env` và điền thông tin thực tế.
- **Frontend:** sao chép `client/.env.example` thành `client/.env` và điền URL Backend + Google Client ID.

```bash
# Tại thư mục gốc EVA_fashion_shop-main
cp server/.env.example server/.env
cp client/.env.example client/.env
```

---

## 8. Danh sách các API Key cần tự cấu hình

### Backend (`server/.env`)

| Nhóm | Biến môi trường | Mục đích |
|---|---|---|
| **Server & CORS** | `PORT`, `CLIENT_URL`, `CORS_ORIGINS` | Cổng API (`3000`) và danh sách domain Frontend được phép gọi API |
| **Database** | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Thông tin kết nối MySQL 8 |
| **JWT** | `JWT_SECRET`, `JWT_EXPIRES_IN` | Chuỗi bí mật ký JWT và thời hạn token |
| **Google OAuth** | `GOOGLE_CLIENT_ID` | Xác thực Google ID Token ở Backend |
| **AI & RAG** | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_EMBEDDING_MODEL`, `QDRANT_URL`, `QDRANT_API_KEY`, `QDRANT_COLLECTION` | Chatbot Gemini & tìm kiếm vector Qdrant |
| **Cloudinary** | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Upload và lưu trữ ảnh trên CDN |
| **GHN** | `GHN_API_URL`, `GHN_TOKEN`, `GHN_SHOP_ID`, `GHN_FROM_*` | Tính phí vận chuyển & thông tin kho gửi hàng |
| **Fal.ai** | `FAL_KEY` | Gọi model thử đồ ảo Virtual Try-On |
| **SePay** | `SEPAY_BANK_CODE`, `SEPAY_ACCOUNT_NUMBER`, `SEPAY_ACCOUNT_NAME`, `SEPAY_PREFIX`, `SEPAY_WEBHOOK_API_KEY` | Tạo VietQR và xác thực Webhook thanh toán |

### Frontend (`client/.env`)

| Biến môi trường | Mục đích |
|---|---|
| `VITE_API_URL` | Đường dẫn API Backend (VD: `http://localhost:3000/api`) |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth Client ID (public client ID cho nút đăng nhập Google) |

---

## 9. Hướng dẫn chạy dự án (Development)

Mở 2 terminal riêng biệt:

- **Terminal 1 (Backend — mặc định cổng `3000`):**
  ```bash
  cd server
  npm run dev
  ```
- **Terminal 2 (Frontend — mặc định cổng `5173`):**
  ```bash
  cd client
  npm run dev
  ```

---

## 10. Hướng dẫn build và triển khai

- **Kiểm tra & Build Frontend:**
  ```bash
  cd client
  npm run build
  ```
  Thư mục `client/dist/` sinh ra có thể deploy lên **Vercel** (đã có `client/vercel.json` cấu hình rewrite SPA). Nhớ khai báo `VITE_API_URL` và `VITE_GOOGLE_CLIENT_ID` trên Environment Variables của Vercel.
- **Triển khai Backend:**
  Deploy thư mục `server/` lên **Railway / Render / VPS**, cấu hình đầy đủ biến môi trường từ `server/.env.example`, và thêm domain Frontend production vào `CLIENT_URL` / `CORS_ORIGINS`. Chạy bằng lệnh:
  ```bash
  npm start
  ```

---

## 11. Những lưu ý quan trọng về bảo mật

1. **Không đưa secret lên Frontend:** Các biến bắt đầu bằng `VITE_` sẽ được nhúng vào bundle JavaScript phía trình duyệt. Tuyệt đối không đặt `JWT_SECRET`, `GEMINI_API_KEY`, `FAL_KEY`, `CLOUDINARY_API_SECRET`, `GHN_TOKEN`, `SEPAY_WEBHOOK_API_KEY` hoặc mật khẩu DB ở Frontend.
2. **Bảo vệ `.env` trước khi push Git:** Kiểm tra `git status` luôn đảm bảo `.env`, `server/.env`, `client/.env`, `uploads/`, `node_modules/`, `dist/` không nằm trong danh sách commit.
3. **Thay đổi khóa mặc định khi lên Production:** Dùng chuỗi ngẫu nhiên đủ mạnh cho `JWT_SECRET` và `SEPAY_WEBHOOK_API_KEY`, bật HTTPS cho cả Frontend và Backend.
4. **Giới hạn tần suất (Rate Limit):** Server đã tích hợp sẵn rate limiting cho các tuyến nhạy cảm (`/api/auth/login`, `/api/auth/register`, `/api/auth/google`, `/api/ai/chat`, `/api/try-on`) và các HTTP security headers cơ bản.

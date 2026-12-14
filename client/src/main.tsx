/**
 * [File]: main.tsx
 * [Khu vực]: Khởi tạo ứng dụng
 * [Mô tả]: Điểm khởi chạy React gắn <App /> vào thẻ #root trong index.html
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

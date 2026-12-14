/**
 * [File]: product.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module product.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */
export {
  getProducts,
  getProductById,
  getProductOptions,
} from "./product-public.controller.js";

export {
  createProduct,
  getAdminProductById,
  updateProduct,
  deleteProduct,
  quickCreateOption,
  getAdminProducts,
} from "./product-admin.controller.js";

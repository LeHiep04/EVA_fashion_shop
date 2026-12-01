/**
 * Chuẩn hóa chuỗi tiếng Việt về chữ thường không dấu.
 */
export function normalizeVietnamese(value = "") {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/**
 * Chuẩn hóa chuỗi tiếng Việt chỉ giữ chữ cái và số cách nhau bởi khoảng trắng.
 */
export function normalizeAlphanumeric(value = "") {
  return normalizeVietnamese(value)
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Tạo slug thân thiện URL từ tên tiếng Việt.
 */
export function createSlug(value = "") {
  return normalizeVietnamese(value)
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

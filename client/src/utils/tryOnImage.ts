const maxInput = 12 * 1024 * 1024;
const maxPixels = 24_000_000;
const maxEdge = 1600;

export async function prepareTryOnImage(file: File): Promise<Blob> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Chọn ảnh JPG, PNG hoặc WebP.");
  if (!file.size || file.size > maxInput) throw new Error("Ảnh gốc phải nhỏ hơn hoặc bằng 12 MB.");
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const hex = Array.from(header, byte => byte.toString(16).padStart(2, "0")).join("");
  const matches = file.type === "image/jpeg" ? hex.startsWith("ffd8ff") : file.type === "image/png"
    ? hex.startsWith("89504e470d0a1a0a") : hex.startsWith("52494646") && hex.slice(16) === "57454250";
  if (!matches) throw new Error("Nội dung tệp không khớp định dạng ảnh.");
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error("Không đọc được ảnh. Hãy chọn tệp khác."); }
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > maxPixels) {
      throw new Error("Ảnh có kích thước quá lớn. Hãy chọn ảnh nhỏ hơn.");
    }
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Trình duyệt không thể xử lý ảnh.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    try {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.86));
      if (!blob || blob.size > 5 * 1024 * 1024) throw new Error("Không thể nén ảnh xuống dưới 5 MB.");
      return blob;
    } finally { canvas.width = 0; canvas.height = 0; }
  } finally { bitmap.close(); }
}

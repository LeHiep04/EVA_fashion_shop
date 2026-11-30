export function contentError(status, message) {
  return Object.assign(new Error(message), { status });
}

export function contentText(value, label, max, required = false) {
  const text = value === undefined && !required ? "" : value;
  if (typeof text !== "string" || [...text.trim()].length > max || (required && !text.trim())) {
    throw contentError(400, `${label} ${required ? `phải có từ 1 đến ${max} ký tự` : `tối đa ${max} ký tự`}.`);
  }
  return text.trim();
}

export function contentInteger(value, label, max = Number.MAX_SAFE_INTEGER) {
  const number = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value))
    ? Number(value)
    : NaN;
  if (!Number.isSafeInteger(number) || number < 1 || number > max) {
    throw contentError(400, `${label} không hợp lệ.`);
  }
  return number;
}

export function contentUrl(value, label) {
  const url = contentText(value, label, 2048);
  if (!url) return "";

  const safeCharacters = !/[\s\\\x00-\x1f\x7f]/.test(url);
  if (safeCharacters && url.startsWith("/") && !url.startsWith("//")) return url;
  if (safeCharacters && /^https:\/\/[^/]/i.test(url)) {
    try {
      const external = new URL(url);
      if (external.protocol === "https:" && external.hostname && !external.username && !external.password) return url;
    } catch {
      // Report malformed URLs through the same validation error.
    }
  }

  throw contentError(400, `${label} phải là đường dẫn nội bộ bắt đầu bằng / hoặc URL HTTPS hợp lệ.`);
}

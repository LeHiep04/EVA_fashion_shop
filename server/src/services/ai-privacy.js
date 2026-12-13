// Best-effort minimization; not a guarantee of detecting every secret or PII.
export function redactAI(value) {
  return String(value ?? "")
    .replace(/\bBearer\s+[^\s,;]+/gi, "[REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[REDACTED]")
    .replace(/\bAIza[\w-]{20,}\b/g, "[REDACTED]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED]")
    .replace(/(?:\+84|0)(?:[ .-]?\d){9,10}\b/g, "[REDACTED]")
    .replace(/\b(?:\d[ -]?){9,19}\b/g, "[REDACTED]")
    .replace(/(?:mật khẩu|mat khau|password|api[_ -]?key|secret|otp|recovery[_ -]?code|mã khôi phục|địa chỉ|dia chi|address)\s*[:=]\s*[^\n]+/giu, "[REDACTED]");
}
export function boundedText(value, maxBytes) {
  let text = redactAI(value);
  while (Buffer.byteLength(text, "utf8") > maxBytes) text = text.slice(0, Math.floor(text.length * 0.85));
  return text;
}

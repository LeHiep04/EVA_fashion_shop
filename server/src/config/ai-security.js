function integer(name, fallback, max) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error(`Invalid ${name}`);
  return value;
}
export const limits = Object.freeze({
  guest: integer("AI_GUEST_PER_MIN", 5, 60),
  customer: integer("AI_CUSTOMER_PER_MIN", 10, 120),
  total: integer("AI_TOTAL_PER_MIN", 60, 600),
  concurrent: integer("AI_CONCURRENCY", 3, 10),
  daily: integer("AI_DAILY_PROVIDER_CALLS", 200, 10000),
  inputTokens: integer("AI_INPUT_TOKENS", 16000, 32000),
  outputTokens: 768,
});
export function aiError(status, code, retryAfter) {
  return Object.assign(new Error(code), { status, code, retryAfter });
}

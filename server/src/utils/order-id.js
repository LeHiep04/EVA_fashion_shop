export function readOrderId(value) {
  if (typeof value !== "string" && !Number.isSafeInteger(value)) return null;
  const id = String(value);
  return /^[1-9]\d{0,19}$/.test(id) && BigInt(id) <= 18_446_744_073_709_551_615n ? id : null;
}

export function serializeOrderId(id) {
  const numeric = Number(id);
  return Number.isSafeInteger(numeric) ? numeric : id;
}

export function compareUnsignedIds(left, right) {
  left = String(left);
  right = String(right);
  return left.length - right.length || (left < right ? -1 : Number(left > right));
}

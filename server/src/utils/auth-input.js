export function normalizeAuthEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function isNewPassword(value) {
  return typeof value === "string" && Buffer.byteLength(value) <= 72
    && [...value].length >= 8 && Boolean(value.trim()) && !value.includes("\0");
}

export function isExistingPassword(value) {
  return typeof value === "string" && value.length > 0 && Buffer.byteLength(value) <= 1024;
}

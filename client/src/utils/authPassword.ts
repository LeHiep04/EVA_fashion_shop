export function isNewPassword(value: string) {
  return new TextEncoder().encode(value).length <= 72 && [...value].length >= 8
    && Boolean(value.trim()) && !value.includes("\0");
}

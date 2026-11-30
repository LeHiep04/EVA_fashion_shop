export function storefrontUrl(value: string): string | null {
  const url = value.trim();
  if (/[\s\\]/.test(url) || [...url].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return null;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  if (!/^https:\/\/[^/]/i.test(url)) return null;

  try {
    const external = new URL(url);
    return external.hostname && !external.username && !external.password ? url : null;
  } catch {
    return null;
  }
}

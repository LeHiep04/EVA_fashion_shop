/**
 * [File]: StoreSettingsContext.tsx
 * [Khu vực]: Context toàn cục
 * [Mô tả]: Quản lý cấu hình thương hiệu động (tên shop, logo, favicon, header/footer) từ /api/settings
 * [Hàm / Thành phần chính]: buildBrandSvgFavicon, initial, svg, updateBrowserFavicon, trimmedLogo, isImageLogo, href, existingIcons
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  DEFAULT_STORE_SETTINGS,
  getPublicStoreSettings,
  type StoreSettings,
} from "../services/settingsService";
import { StoreSettingsContext } from "./store-settings-context";

function buildBrandSvgFavicon(brandName: string): string {
  const initial = (brandName.trim().charAt(0) || "E")
    .toUpperCase()
    .replace(/[<>&"']/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#202a3d"/><text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="#e9bfc3" font-family="Georgia, 'Times New Roman', serif" font-size="38" font-weight="700">${initial}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function updateBrowserFavicon(logoUrl: string, brandName: string) {
  const trimmedLogo = logoUrl.trim();
  const isImageLogo = Boolean(trimmedLogo);
  const href = isImageLogo
    ? trimmedLogo.startsWith("data:")
      ? trimmedLogo
      : `${trimmedLogo}${trimmedLogo.includes("?") ? "&" : "?"}v=${Date.now()}`
    : buildBrandSvgFavicon(brandName);

  const existingIcons = document.querySelectorAll("link[rel*='icon']");
  existingIcons.forEach((el) => el.parentNode?.removeChild(el));

  const iconLink = document.createElement("link");
  iconLink.rel = "icon";
  if (!isImageLogo) {
    iconLink.type = "image/svg+xml";
  }
  iconLink.href = href;
  document.head.appendChild(iconLink);

  const shortcutLink = document.createElement("link");
  shortcutLink.rel = "shortcut icon";
  shortcutLink.href = href;
  document.head.appendChild(shortcutLink);
}

export function StoreSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettingsState] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );
  const [loading, setLoading] = useState(true);

  const applyDocumentMeta = useCallback((data: StoreSettings) => {
    const brand = data.ten_thuong_hieu?.trim() || "EVA";
    const tagline = data.tagline?.trim();
    document.title = tagline ? `${brand} — ${tagline}` : brand;
    updateBrowserFavicon(data.url_logo || "", brand);
  }, []);

  const setSettings = useCallback(
    (next: StoreSettings) => {
      const merged = { ...DEFAULT_STORE_SETTINGS, ...next };
      setSettingsState(merged);
      applyDocumentMeta(merged);
    },
    [applyDocumentMeta]
  );

  const refreshSettings = useCallback(async () => {
    try {
      const data = await getPublicStoreSettings();
      if (data) {
        setSettings(data);
      }
    } catch {
      applyDocumentMeta(DEFAULT_STORE_SETTINGS);
    } finally {
      setLoading(false);
    }
  }, [applyDocumentMeta, setSettings]);

  useEffect(() => {
    let mounted = true;
    getPublicStoreSettings()
      .then((data) => {
        if (mounted && data) {
          const merged = { ...DEFAULT_STORE_SETTINGS, ...data };
          setSettingsState(merged);
          applyDocumentMeta(merged);
        }
      })
      .catch(() => {
        if (mounted) applyDocumentMeta(DEFAULT_STORE_SETTINGS);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [applyDocumentMeta]);

  return (
    <StoreSettingsContext.Provider
      value={{ settings, loading, setSettings, refreshSettings }}
    >
      {children}
    </StoreSettingsContext.Provider>
  );
}

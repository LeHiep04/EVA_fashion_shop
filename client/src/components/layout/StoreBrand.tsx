import { useState, type ReactNode } from "react";
import { storefrontUrl } from "../../utils/storefrontUrl";
import "../../styles/store-brand.css";

function BrandImage({ src, name, fallback }: { src: string; name: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  return failed ? fallback : <img className="store-brand-image" src={src} alt={name} onError={() => setFailed(true)} />;
}

export default function StoreBrand({ logoUrl, name, accent = false }: { logoUrl: string; name: string; accent?: boolean }) {
  const src = storefrontUrl(logoUrl);
  const text = <>{name}{name.endsWith(".") ? null : accent ? <span>.</span> : "."}</>;
  return src ? <BrandImage key={src} src={src} name={name} fallback={text} /> : text;
}

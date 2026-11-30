import { useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation } from "react-router-dom";

export default function ScrollToTop({ containerRef }: { containerRef?: RefObject<HTMLElement | null> }) {
  const { pathname, hash } = useLocation();
  const previousPath = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (containerRef) return;

    const original = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";

    return () => {
      window.history.scrollRestoration = original;
    };
  }, [containerRef]);

  useLayoutEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (hash) return;

    const target = containerRef ? containerRef.current : window;
    target?.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [containerRef, pathname, hash]);

  return null;
}

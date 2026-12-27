import { useLayoutEffect, useState } from "react";

export function useVisualViewport(enabled: boolean) {
  const [bounds, setBounds] = useState<{ height: number; bottom: number }>();

  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !viewport) return;

    const updateBounds = () => {
      // The keyboard can shrink or pan the visual viewport without moving fixed elements.
      const visibleBottom = viewport.offsetTop + viewport.height;
      setBounds({
        height: viewport.height,
        bottom: Math.max(0, document.documentElement.clientHeight - visibleBottom),
      });
    };

    updateBounds();
    window.addEventListener("resize", updateBounds);
    viewport.addEventListener("resize", updateBounds);
    viewport.addEventListener("scroll", updateBounds);
    return () => {
      window.removeEventListener("resize", updateBounds);
      viewport.removeEventListener("resize", updateBounds);
      viewport.removeEventListener("scroll", updateBounds);
    };
  }, [enabled]);

  return enabled ? bounds : undefined;
}

export interface SafeAreaInsets {
  top: number;
  bottom: number;
}

/**
 * `env(safe-area-inset-*)` is only readable through layout, so a hidden probe
 * resolves it. Used to clamp draggable overlays away from the status and
 * gesture bars on Android (`viewport-fit=cover`).
 */
export function readSafeAreaInsets(): SafeAreaInsets {
  if (typeof document === "undefined") return { top: 0, bottom: 0 };
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;visibility:hidden;pointer-events:none;" +
    "padding-top:env(safe-area-inset-top,0px);" +
    "padding-bottom:env(safe-area-inset-bottom,0px)";
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const insets = {
    top: Number.parseFloat(style.paddingTop) || 0,
    bottom: Number.parseFloat(style.paddingBottom) || 0,
  };
  probe.remove();
  return insets;
}

/** Keeps a dragged box of `size` inside the viewport minus the insets. */
export function clampToSafeViewport(
  x: number,
  y: number,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  insets: SafeAreaInsets,
  margin = 6,
): { x: number; y: number } {
  return {
    x: Math.min(Math.max(margin, x), viewport.width - size.width - margin),
    y: Math.min(
      Math.max(margin + insets.top, y),
      viewport.height - size.height - margin - insets.bottom,
    ),
  };
}

import { describe, expect, it } from "vitest";
import { clampToSafeViewport } from "./safeArea";

const size = { width: 200, height: 42 };
const viewport = { width: 390, height: 844 };

describe("clampToSafeViewport", () => {
  it("keeps the dock below the status bar", () => {
    expect(clampToSafeViewport(50, 0, size, viewport, { top: 32, bottom: 0 }).y).toBe(38);
  });

  it("keeps the dock above the gesture bar", () => {
    const { y } = clampToSafeViewport(50, 900, size, viewport, { top: 0, bottom: 24 });
    expect(y).toBe(844 - 42 - 6 - 24);
  });

  it("clamps horizontally inside the margins", () => {
    expect(clampToSafeViewport(-40, 100, size, viewport, { top: 0, bottom: 0 }).x).toBe(6);
    expect(clampToSafeViewport(999, 100, size, viewport, { top: 0, bottom: 0 }).x).toBe(184);
  });
});

import { describe, expect, it } from "vitest";
import { svgNaturalWidth } from "./MermaidDiagram";

describe("svgNaturalWidth", () => {
  it("reads the laid-out width from the viewBox", () => {
    expect(svgNaturalWidth('<svg viewBox="-8 -8 876.5 287" style="max-width: 876px">')).toBe(877);
  });
  it("is null without a usable viewBox", () => {
    expect(svgNaturalWidth("<svg>")).toBeNull();
    expect(svgNaturalWidth('<svg viewBox="0 0 0 10">')).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { natureEffectOf } from "./natures";

describe("natureEffectOf", () => {
  it("names the raised and lowered stat, case-insensitively", () => {
    expect(natureEffectOf("Adamant")).toMatchObject({ up: "atk", down: "spa" });
    expect(natureEffectOf("timid")).toMatchObject({ up: "spe", down: "atk" });
  });

  it("returns null for neutral or unknown natures", () => {
    expect(natureEffectOf("Hardy")).toBeNull();
    expect(natureEffectOf("Serious")).toBeNull();
    expect(natureEffectOf("Nope")).toBeNull();
    expect(natureEffectOf(null)).toBeNull();
  });
});

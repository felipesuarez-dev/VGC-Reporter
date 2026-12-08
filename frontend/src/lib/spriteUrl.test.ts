import { describe, expect, it } from "vitest";

describe("Tatsugiri Mega formes", () => {
  it("all use the Champions artwork", async () => {
    const { showdownSpriteFor } = await import("./spriteUrl");
    for (const name of ["Tatsugiri-Mega", "Tatsugiri-Curly-Mega", "Tatsugiri-Droopy-Mega", "Tatsugiri-Stretchy-Mega", "Tatsugiri Mega"]) {
      expect(showdownSpriteFor(name)).toContain("pokebase.app");
    }
    expect(showdownSpriteFor("Tatsugiri-Droopy")).toContain("showdown");
  });
});

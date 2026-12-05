import { describe, expect, it } from "vitest";
import { buildMegaStoneIndex, isMegaHolder, stoneMatchesHolder, strayMegaStones } from "./mega";

const index = buildMegaStoneIndex([
  { item: "Charizardite X", species: "Charizard", mega: "Charizard-Mega-X" },
  { item: "Heatranite", species: "Heatran", mega: "Heatran-Mega" },
  { item: "Tatsugirinite", species: "Tatsugiri", mega: "Tatsugiri-Curly-Mega" },
  { item: "Tatsugirinite", species: "Tatsugiri-Droopy", mega: "Tatsugiri-Droopy-Mega" },
]);

describe("isMegaHolder", () => {
  it("counts a holder of its own stone", () => {
    expect(isMegaHolder({ species: "Heatran", item: "Heatranite" }, index)).toBe(true);
    expect(isMegaHolder({ species: "Charizard", item: "Charizardite X" }, index)).toBe(true);
  });

  it("counts a species already in Mega form", () => {
    expect(isMegaHolder({ species: "Garchomp-Mega", item: null }, index)).toBe(true);
  });

  it("does not count Eviolite or Meganium", () => {
    expect(isMegaHolder({ species: "Porygon2", item: "Eviolite" }, index)).toBe(false);
    expect(isMegaHolder({ species: "Meganium", item: "Leftovers" }, index)).toBe(false);
  });

  it("does not count a stone held by the wrong species", () => {
    expect(isMegaHolder({ species: "Garchomp", item: "Heatranite" }, index)).toBe(false);
  });

  it("matches every form a stone lists", () => {
    expect(stoneMatchesHolder("Tatsugirinite", "Tatsugiri-Droopy", index)).toBe(true);
    expect(stoneMatchesHolder("Tatsugirinite", "Tatsugiri", index)).toBe(true);
  });
});

describe("strayMegaStones", () => {
  it("lists stones held by a species they do not evolve", () => {
    const members = [
      { species: "Garchomp", item: "Heatranite" },
      { species: "Heatran", item: "Heatranite" },
      { species: "Porygon2", item: "Eviolite" },
      { species: "Charizard", item: null },
    ];
    expect(strayMegaStones(members, index)).toEqual([{ species: "Garchomp", item: "Heatranite" }]);
  });
});

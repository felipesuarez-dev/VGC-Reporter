import { describe, expect, it } from "vitest";
import { canonicalSpeciesId } from "./types";
import { sortPokedex } from "./pokedexSort";

const mons = [
  { name: "Garchomp", num: 445 },
  { name: "Bulbasaur", num: 1 },
  { name: "Heatran", num: 485 },
  { name: "Incineroar", num: 727 },
];
const usage = new Map([
  ["incineroar", 40],
  ["garchomp", 25],
  ["heatran", 10],
]);
const allowed = new Set(["Garchomp", "Heatran", "Incineroar"].map(canonicalSpeciesId));

describe("sortPokedex", () => {
  it("'regulation' keeps only the eligible species, by meta usage", () => {
    expect(sortPokedex(mons, "regulation", usage, allowed).map((p) => p.name)).toEqual([
      "Incineroar",
      "Garchomp",
      "Heatran",
    ]);
  });

  it("'regulation' shows nothing until the allow-list is loaded", () => {
    expect(sortPokedex(mons, "regulation", usage, null)).toEqual([]);
  });

  it("'usage' keeps everybody, unknown usage last", () => {
    expect(sortPokedex(mons, "usage", usage, null).map((p) => p.name)).toEqual([
      "Incineroar",
      "Garchomp",
      "Heatran",
      "Bulbasaur",
    ]);
  });

  it("'generation' orders by dex number", () => {
    expect(sortPokedex(mons, "generation", usage, null)[0].name).toBe("Bulbasaur");
  });

  it("'alphabetical' orders by name", () => {
    expect(sortPokedex(mons, "alphabetical", usage, null).map((p) => p.name)).toEqual([
      "Bulbasaur",
      "Garchomp",
      "Heatran",
      "Incineroar",
    ]);
  });
});

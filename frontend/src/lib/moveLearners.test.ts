import { describe, expect, it } from "vitest";
import { moveLearners } from "./moveLearners";

const pokedex = [
  { id: "rillaboom", name: "Rillaboom" },
  { id: "grookey", name: "Grookey" },
  { id: "incineroar", name: "Incineroar" },
];

describe("moveLearners", () => {
  it("lists who learns the move, optionally only the legal ones", () => {
    const index = { grassyglide: ["rillaboom", "grookey"] };
    expect(moveLearners("Grassy Glide", index, pokedex, null).map((p) => p.name)).toEqual(["Grookey", "Rillaboom"]);
    expect(moveLearners("Grassy Glide", index, pokedex, ["Rillaboom"]).map((p) => p.name)).toEqual(["Rillaboom"]);
  });

  it("is empty for an unknown move or a missing index", () => {
    expect(moveLearners("Nope", { grassyglide: ["rillaboom"] }, pokedex, null)).toEqual([]);
    expect(moveLearners("Grassy Glide", null, pokedex, null)).toEqual([]);
  });

  it("counts Megas through their base form", () => {
    const dex = [{ id: "heatran", name: "Heatran" }, { id: "heatranmega", name: "Heatran-Mega" }];
    expect(moveLearners("Magma Storm", { magmastorm: ["heatran"] }, dex, null).map((p) => p.name)).toEqual([
      "Heatran",
      "Heatran-Mega",
    ]);
  });
});

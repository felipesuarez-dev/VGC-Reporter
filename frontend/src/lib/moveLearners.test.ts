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
});

import { describe, expect, it } from "vitest";
import { canBuild, isOwned, parseOwned, serializeOwned, toggleOwned } from "./collection";

describe("collection", () => {
  it("parses what it serializes and survives garbage", () => {
    const owned = toggleOwned(toggleOwned(new Set(), "Incineroar"), "Flutter Mane");
    expect(parseOwned(serializeOwned(owned))).toEqual(owned);
    expect(parseOwned("not json").size).toBe(0);
    expect(parseOwned(undefined).size).toBe(0);
  });

  it("toggles a species on and off", () => {
    const owned = toggleOwned(new Set(), "Incineroar");
    expect(isOwned("Incineroar", owned)).toBe(true);
    expect(isOwned("Incineroar", toggleOwned(owned, "Incineroar"))).toBe(false);
  });

  it("a Mega counts as owned when the base species is", () => {
    const owned = toggleOwned(new Set(), "Charizard");
    expect(isOwned("Charizard-Mega-Y", owned)).toBe(true);
  });

  it("a regional form is a different Pokémon", () => {
    const owned = toggleOwned(new Set(), "Raichu");
    expect(isOwned("Raichu-Alola", owned)).toBe(false);
  });

  it("a team is buildable only when every member is owned", () => {
    const owned = ["Incineroar", "Rillaboom", "Garchomp"].reduce(toggleOwned, new Set<string>());
    expect(canBuild(["Incineroar", "Garchomp-Mega"], owned)).toBe(true);
    expect(canBuild(["Incineroar", "Pelipper"], owned)).toBe(false);
  });
});

describe("boxEntries", () => {
  it("lists the owned base forms once, sorted, with their legality", async () => {
    const { boxEntries } = await import("./collection");
    const pokedex = [{ name: "Rillaboom" }, { name: "Heatran" }, { name: "Heatran-Mega" }, { name: "Pikachu" }];
    const owned = new Set(["rillaboom", "heatran"]);
    const entries = boxEntries(pokedex, owned, ["Heatran"]);
    expect(entries.map((e) => [e.pokemon.name, e.legal])).toEqual([
      ["Heatran", true],
      ["Rillaboom", false],
    ]);
  });
});

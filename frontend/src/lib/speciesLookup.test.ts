import { describe, expect, it } from "vitest";
import type { Pokemon } from "./types";
import { resolveSpecies } from "./speciesLookup";

const mon = (name: string): Pokemon =>
  ({ id: name.toLowerCase().replace(/[^a-z0-9]/g, ""), name }) as unknown as Pokemon;
const dex = ["Heatran", "Heatran-Mega", "Charizard", "Charizard-Mega-Y", "Rotom-Wash", "Tatsugiri"].map(mon);

describe("resolveSpecies", () => {
  it("finds the exact name and ignores case, spaces and dashes", () => {
    expect(resolveSpecies("Heatran", dex)?.name).toBe("Heatran");
    expect(resolveSpecies(" heatran ", dex)?.name).toBe("Heatran");
    expect(resolveSpecies("rotom wash", dex)?.name).toBe("Rotom-Wash");
  });

  it("reads 'Mega X' and 'Mega X Y' the way models and players write them", () => {
    expect(resolveSpecies("Mega Heatran", dex)?.name).toBe("Heatran-Mega");
    expect(resolveSpecies("Mega Charizard Y", dex)?.name).toBe("Charizard-Mega-Y");
  });

  it("returns undefined for unknown species and empty input", () => {
    expect(resolveSpecies("Missingno", dex)).toBeUndefined();
    expect(resolveSpecies("", dex)).toBeUndefined();
  });
});

describe("Megas listed per forme", () => {
  it("resolves Tatsugiri-Mega to a forme the Pokédex has", async () => {
    const { resolveSpecies } = await import("./speciesLookup");
    const dex = ["Tatsugiri", "Tatsugiri-Droopy-Mega", "Tatsugiri-Curly-Mega", "Heatran-Mega"].map(
      (name) => ({ id: name.toLowerCase().replace(/[^a-z0-9]/g, ""), name }) as never,
    );
    expect(resolveSpecies("Tatsugiri-Mega", dex)?.name).toBe("Tatsugiri-Curly-Mega");
    expect(resolveSpecies("Heatran-Mega", dex)?.name).toBe("Heatran-Mega");
    expect(resolveSpecies("Pikachu-Mega", dex)).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { Field } from "@smogon/calc";
import { emptyTeamMember } from "../types";
import { toCalcPokemon } from "./calc";
import { cheapestSurvival, survivalSpread } from "./survival";

describe("cheapestSurvival", () => {
  it("finds the cheapest HP + defense split for a monotonic threshold", () => {
    // Survives when hp + 2·def ≥ 40 (defense is worth double here).
    const best = cheapestSurvival((hp, def) => hp + 2 * def >= 40, 66);
    expect(best).toEqual({ hp: 0, def: 20, total: 20 });
  });

  it("on equal cost prefers HP, which also helps against the other side", () => {
    expect(cheapestSurvival((hp, def) => hp + def >= 30, 66)).toEqual({ hp: 30, def: 0, total: 30 });
  });

  it("respects the per-stat cap and the remaining budget", () => {
    expect(cheapestSurvival((hp, def) => hp + def >= 70, 66)).toBeNull();
    expect(cheapestSurvival((hp, def) => hp + def >= 30, 20)).toBeNull();
  });

  it("costs nothing when the hit is already survived", () => {
    expect(cheapestSurvival(() => true, 66)).toEqual({ hp: 0, def: 0, total: 0 });
  });
});

describe("survivalSpread", () => {
  const member = (species: string, over = {}) =>
    toCalcPokemon({ ...emptyTeamMember(species), ...over }, "champions", new Map()).pokemon!;

  it("finds a spread that turns a KO into a survival against a physical hit", () => {
    const attacker = member("Garchomp", { nature: "Adamant", stat_points: { hp: 0, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 } });
    const defender = { species: "Incineroar", item: null, ability: "Intimidate", nature: "Careful" as const, stat_points: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } };
    const result = survivalSpread(attacker, defender, "Earthquake", new Field());
    expect(result?.stat).toBe("def");
    expect(result!.total).toBeLessThanOrEqual(64);
  });

  it("uses Special Defense for special moves", () => {
    const attacker = member("Gholdengo", { nature: "Modest", stat_points: { hp: 0, atk: 0, def: 0, spa: 32, spd: 0, spe: 32 } });
    const defender = { species: "Incineroar", item: null, ability: "Intimidate", nature: "Careful" as const, stat_points: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } };
    expect(survivalSpread(attacker, defender, "Shadow Ball", new Field())?.stat).toBe("spd");
  });
});

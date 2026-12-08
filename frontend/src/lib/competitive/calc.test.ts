import { describe, expect, it } from "vitest";
import { Field } from "@smogon/calc";
import {
  bestDamage,
  buildMoveIndex,
  buildPokedexIndex,
  koClass,
  koLabel,
  speedFor,
  toCalcPokemon,
} from "./calc";
import { DEFAULT_FIELD } from "./field";
import { emptyTeamMember, type Pokemon, type TeamMember } from "../types";

function mon(
  name: string,
  types: Pokemon["types"],
  base: Pokemon["base_stats"],
  abilities: string[] = ["Intimidate"],
): Pokemon {
  return {
    id: name.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
    name,
    num: 1,
    types,
    base_stats: base,
    abilities,
    sprite_url: "",
    sprite_fallback_url: null,
    home_sprite_url: null,
  };
}

const stats = (over: Partial<Pokemon["base_stats"]> = {}) => ({
  hp: 80,
  atk: 80,
  def: 80,
  spa: 80,
  spd: 80,
  spe: 80,
  ...over,
});

const pokedex = buildPokedexIndex([
  mon("Raichu-Mega-Y", ["Electric", "Psychic"], stats({ hp: 60, spa: 135, spe: 150 }), [
    "No Guard",
  ]),
  mon("Incineroar", ["Fire", "Dark"], stats({ hp: 95, atk: 115, def: 90, spd: 90, spe: 60 }), [
    "Intimidate",
  ]),
  mon("Rillaboom", ["Grass"], stats({ hp: 100, atk: 125, def: 90, spd: 70, spe: 85 }), [
    "Grassy Surge",
  ]),
  mon("Gengar", ["Ghost", "Poison"], stats({ hp: 60, spa: 130, spe: 110 }), [
    "Cursed Body",
  ]),
  mon("Pelipper", ["Water", "Flying"], stats({ hp: 60, spa: 95, spe: 65 }), [
    "Drizzle",
  ]),
]);

function member(species: string, over: Partial<TeamMember> = {}): TeamMember {
  return { ...emptyTeamMember(species), ...over };
}

const champs = { hp: 2, atk: 0, def: 0, spa: 32, spd: 0, spe: 32 };

describe("toCalcPokemon", () => {
  it("uses Pokédex overrides for a Champions Mega unknown to gen 9", () => {
    const result = toCalcPokemon(
      member("Raichu-Mega-Y", {
        item: "Raichunite Y",
        ability: "No Guard",
        nature: "Timid",
        stat_points: champs,
      }),
      "champions",
      pokedex,
    );
    expect(result.pokemon).not.toBeNull();
    expect(result.error).toBeNull();
    expect(result.overridden).toBe(true);
    expect(result.pokemon?.stats.hp).toBeGreaterThan(0);
    expect(result.pokemon?.stats.spe).toBeGreaterThan(150);
  });

  it("uses the native gen 9 entry when the species is known", () => {
    const result = toCalcPokemon(
      member("Incineroar", { ability: "Intimidate", nature: "Careful" }),
      "champions",
      pokedex,
    );
    expect(result.pokemon).not.toBeNull();
    expect(result.overridden).toBe(false);
  });

  it("returns an explicit error instead of a 0% entry", () => {
    const result = toCalcPokemon(
      member("Missingno-Mega-Z"),
      "champions",
      pokedex,
    );
    expect(result.pokemon).toBeNull();
    expect(result.error).toBe("species");
  });
});

describe("bestDamage", () => {
  const incineroar = toCalcPokemon(
    member("Incineroar", {
      ability: "Intimidate",
      nature: "Adamant",
      stat_points: { hp: 32, atk: 32, def: 0, spa: 0, spd: 0, spe: 2 },
      moves: ["Flare Blitz", "Fake Out", "Parting Shot", "Protect"],
    }),
    "champions",
    pokedex,
  ).pokemon!;
  const rillaboom = toCalcPokemon(
    member("Rillaboom", {
      ability: "Grassy Surge",
      nature: "Adamant",
      stat_points: { hp: 32, atk: 32, def: 0, spa: 0, spd: 0, spe: 2 },
      moves: ["Grassy Glide", "Wood Hammer", "U-turn", "Protect"],
    }),
    "champions",
    pokedex,
  ).pokemon!;
  const gengar = toCalcPokemon(
    member("Gengar", { ability: "Cursed Body", nature: "Timid" }),
    "champions",
    pokedex,
  ).pokemon!;
  const pelipper = toCalcPokemon(
    member("Pelipper", { ability: "Drizzle", nature: "Modest" }),
    "champions",
    pokedex,
  ).pokemon!;
  const raichuMega = toCalcPokemon(
    member("Raichu-Mega-Y", {
      item: "Raichunite Y",
      ability: "No Guard",
      nature: "Timid",
      stat_points: champs,
      moves: ["Thunderbolt"],
    }),
    "champions",
    pokedex,
  ).pokemon!;
  const index = buildMoveIndex(undefined);
  const field = new Field();

  it("deals real damage with a Champions Mega, not a 0% placeholder", () => {
    const result = bestDamage(
      raichuMega,
      incineroar,
      ["Thunderbolt"],
      field,
      index,
    );
    expect(result.state).toBe("ok");
    expect(result.pct).toBeGreaterThan(0);
  });

  it("resolves localized move names before asking the calculator", () => {
    const table = {
      abilities: {},
      items: {},
      moves: {
        fakeout: {
          en: "Fake Out",
          es: "Sorpresa",
          fr: "Bluff",
          it: "Finto",
          pt: "Finta",
          es419: "Sorpresa",
        },
      },
    };
    const localizedIndex = buildMoveIndex(table);
    const result = bestDamage(
      incineroar,
      rillaboom,
      ["Sorpresa"],
      field,
      localizedIndex,
    );
    expect(result.state).toBe("ok");
    expect(result.move).toBe("Fake Out");
  });

  it("computes a real percentage for a legal attacking move", () => {
    const result = bestDamage(incineroar, rillaboom, ["Flare Blitz"], field, index);
    expect(result.state).toBe("ok");
    expect(result.pct).toBeGreaterThan(0);
    expect(result.move).toBe("Flare Blitz");
  });

  it("reports immunity as 0× instead of a missing value", () => {
    const result = bestDamage(incineroar, gengar, ["Fake Out"], field, index);
    expect(result.state).toBe("immune");
    expect(result.pct).toBe(0);
  });

  it("distinguishes no moves, status-only sets and unknown moves", () => {
    expect(bestDamage(incineroar, gengar, [], field, index).state).toBe("no-moves");
    expect(
      bestDamage(incineroar, gengar, ["Protect"], field, index).state,
    ).toBe("no-damage");
    expect(
      bestDamage(incineroar, gengar, ["Not A Real Move"], field, index).state,
    ).toBe("unknown");
  });

  it("applies rain and sun to Water and Fire damage", () => {
    const rain = new Field({ weather: "Rain" });
    const sun = new Field({ weather: "Sun" });
    const surfNeutral = bestDamage(pelipper, incineroar, ["Surf"], field, index);
    const surfRain = bestDamage(pelipper, incineroar, ["Surf"], rain, index);
    const surfSun = bestDamage(pelipper, incineroar, ["Surf"], sun, index);
    expect(surfRain.pct!).toBeGreaterThan(surfNeutral.pct!);
    expect(surfSun.pct!).toBeLessThan(surfNeutral.pct!);

    const flareNeutral = bestDamage(incineroar, rillaboom, ["Flare Blitz"], field, index);
    const flareSun = bestDamage(incineroar, rillaboom, ["Flare Blitz"], sun, index);
    expect(flareSun.pct!).toBeGreaterThan(flareNeutral.pct!);
  });

  it("applies terrain and critical hits", () => {
    const grassy = new Field({ terrain: "Grassy" });
    const glideNeutral = bestDamage(rillaboom, incineroar, ["Grassy Glide"], field, index);
    const glideGrassy = bestDamage(rillaboom, incineroar, ["Grassy Glide"], grassy, index);
    expect(glideGrassy.pct!).toBeGreaterThan(glideNeutral.pct!);

    const normal = bestDamage(incineroar, rillaboom, ["Flare Blitz"], field, index);
    const crit = bestDamage(
      incineroar,
      rillaboom,
      ["Flare Blitz"],
      field,
      index,
      "max",
      true,
    );
    expect(crit.pct!).toBeGreaterThanOrEqual(normal.pct!);
  });

  it("applies screens, Helping Hand and Friend Guard", () => {
    const base = bestDamage(
      incineroar,
      rillaboom,
      ["Flare Blitz"],
      field,
      index,
    );
    const reflect = new Field();
    reflect.defenderSide.isReflect = true;
    const reflected = bestDamage(
      incineroar,
      rillaboom,
      ["Flare Blitz"],
      reflect,
      index,
    );
    expect(reflected.pct!).toBeLessThan(base.pct!);

    const helping = new Field();
    helping.attackerSide.isHelpingHand = true;
    const helped = bestDamage(
      incineroar,
      rillaboom,
      ["Flare Blitz"],
      helping,
      index,
    );
    expect(helped.pct!).toBeGreaterThan(base.pct!);

    const friendGuard = new Field();
    friendGuard.defenderSide.isFriendGuard = true;
    const guarded = bestDamage(
      incineroar,
      rillaboom,
      ["Flare Blitz"],
      friendGuard,
      index,
    );
    expect(guarded.pct!).toBeLessThan(base.pct!);

    const surf = bestDamage(pelipper, incineroar, ["Surf"], field, index);
    const lightScreen = new Field();
    lightScreen.defenderSide.isLightScreen = true;
    const screened = bestDamage(
      pelipper,
      incineroar,
      ["Surf"],
      lightScreen,
      index,
    );
    expect(screened.pct!).toBeLessThan(surf.pct!);
  });

  it("applies Intimidate to physical damage only", () => {
    const physical = bestDamage(
      incineroar,
      rillaboom,
      ["Flare Blitz"],
      field,
      index,
    );
    const intimidated = bestDamage(
      incineroar,
      rillaboom,
      ["Flare Blitz"],
      field,
      index,
      "max",
      false,
      true,
    );
    expect(intimidated.pct!).toBeLessThan(physical.pct!);

    const special = bestDamage(pelipper, incineroar, ["Surf"], field, index);
    const specialIntimidated = bestDamage(
      pelipper,
      incineroar,
      ["Surf"],
      field,
      index,
      "max",
      false,
      true,
    );
    expect(specialIntimidated.pct!).toBe(special.pct!);
  });

  const attacker = (species: string, ability: string, moves: string[], nature: TeamMember["nature"] = "Adamant") =>
    toCalcPokemon(
      member(species, {
        ability,
        nature,
        stat_points: { hp: 32, atk: 32, def: 0, spa: 32, spd: 0, spe: 2 },
        moves,
      }),
      "champions",
      pokedex,
    ).pokemon!;

  it("ignores Intimidate on Clear Body, Inner Focus and friends", () => {
    const metagross = attacker("Metagross", "Clear Body", ["Iron Head"]);
    const plain = bestDamage(metagross, rillaboom, ["Iron Head"], field, index);
    const hit = bestDamage(metagross, rillaboom, ["Iron Head"], field, index, "max", false, true);
    expect(hit.pct).toBe(plain.pct);
  });

  it("Defiant turns Intimidate into a net Attack boost", () => {
    const kingambit = attacker("Kingambit", "Defiant", ["Kowtow Cleave"]);
    const plain = bestDamage(kingambit, rillaboom, ["Kowtow Cleave"], field, index);
    const hit = bestDamage(kingambit, rillaboom, ["Kowtow Cleave"], field, index, "max", false, true);
    expect(hit.pct!).toBeGreaterThan(plain.pct!);
  });

  it("Competitive raises Special Attack when intimidated", () => {
    const milotic = attacker("Milotic", "Competitive", ["Scald"], "Modest");
    const plain = bestDamage(milotic, incineroar, ["Scald"], field, index);
    const hit = bestDamage(milotic, incineroar, ["Scald"], field, index, "max", false, true);
    expect(hit.pct!).toBeGreaterThan(plain.pct!);
  });

  it("reports the minimum roll and the KO class of the chosen move", () => {
    const result = bestDamage(incineroar, rillaboom, ["Flare Blitz"], field, index);
    expect(result.minPct!).toBeGreaterThan(0);
    expect(result.minPct!).toBeLessThanOrEqual(result.pct!);
    expect(result.koClass).toBe(koClass(result.minPct, result.pct));
  });

  it("reports the priority of the chosen move", () => {
    expect(bestDamage(incineroar, gengar, ["Fake Out"], field, index).priority).toBe(0);
    expect(bestDamage(incineroar, rillaboom, ["Fake Out"], field, index).priority).toBe(3);
    const grassy = new Field({ terrain: "Grassy" });
    expect(bestDamage(rillaboom, incineroar, ["Grassy Glide"], grassy, index).priority).toBe(1);
    expect(bestDamage(rillaboom, incineroar, ["Grassy Glide"], field, index).priority).toBe(0);
  });


  it("supports average damage for variance", () => {
    const max = bestDamage(incineroar, rillaboom, ["Flare Blitz"], field, index);
    const average = bestDamage(
      incineroar,
      rillaboom,
      ["Flare Blitz"],
      field,
      index,
      "average",
    );
    expect(average.pct!).toBeLessThanOrEqual(max.pct!);
  });
});

describe("koLabel", () => {
  it("labels guaranteed and multi-hit ranges without inventing numbers", () => {
    expect(koLabel(null)).toBeNull();
    expect(koLabel(0)).toBeNull();
    expect(koLabel(112)).toBe("KO");
    expect(koLabel(55)).toBe("2HKO");
    expect(koLabel(34)).toBe("3HKO");
    expect(koLabel(12)).toBeNull();
  });
});

describe("speedFor", () => {
  const base = member("Pelipper", {
    ability: "Drizzle",
    item: null,
    moves: ["Tailwind"],
  });
  const pokemon = toCalcPokemon(base, "champions", pokedex).pokemon!;

  it("applies Tailwind, Choice Scarf and Swift Swim from the real set", () => {
    const tailwind = speedFor(
      pokemon,
      base,
      { ...DEFAULT_FIELD, tailwindMine: true },
      "mine",
    );
    const scarf = speedFor(
      pokemon,
      { ...base, item: "Choice Scarf" },
      DEFAULT_FIELD,
      "mine",
    );
    expect(tailwind).toBeGreaterThan(pokemon.stats.spe);
    expect(scarf).toBeGreaterThan(pokemon.stats.spe);

    const swiftSwim = member("Pelipper", { ability: "Swift Swim" });
    const rain = speedFor(
      pokemon,
      swiftSwim,
      { ...DEFAULT_FIELD, weather: "Rain" },
      "mine",
    );
    expect(rain).toBeGreaterThan(pokemon.stats.spe);
  });

  it("does not use the rival's Tailwind on our side", () => {
    const ours = speedFor(
      pokemon,
      base,
      { ...DEFAULT_FIELD, tailwindRival: true },
      "mine",
    );
    expect(ours).toBe(pokemon.stats.spe);
  });
});

describe("koClass", () => {
  it("is guaranteed only when the lowest roll reaches 100%", () => {
    expect(koClass(100, 118)).toBe("guaranteed");
    expect(koClass(92, 108)).toBe("possible");
    expect(koClass(40, 48)).toBe("none");
    expect(koClass(null, null)).toBeNull();
  });
});

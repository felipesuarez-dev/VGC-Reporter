import {
  calculate,
  Field,
  Generations,
  Move as CalcMove,
  Pokemon as CalcPokemon,
  toID,
  type State,
} from "@smogon/calc";
import {
  canonicalSpeciesId,
  type Pokemon,
  type PokemonType,
  type TeamMember,
  type TranslationTable,
} from "../types";
import { statPointsToEvs } from "../champions";
import { effectiveSpeed, type SpeedAbility } from "./speed";
import type { DamageMode, LabFieldState } from "./field";

const GEN = Generations.get(9);

export type PokedexIndex = ReadonlyMap<string, Pokemon>;
export type MoveIndex = ReadonlyMap<string, string>;

type SpecieOverrides = NonNullable<State.Pokemon["overrides"]>;

export interface CalcMember {
  pokemon: CalcPokemon | null;
  error: "species" | null;
  overridden: boolean;
}

export type DamageState =
  | "ok"
  | "immune"
  | "no-moves"
  | "no-damage"
  | "unknown";

export interface DamageResult {
  pct: number | null;
  move: string | null;
  moveType: PokemonType | null;
  state: DamageState;
  ko: string | null;
}

const SPEED_ABILITY_IDS: Record<string, SpeedAbility> = {
  swiftswim: "swift-swim",
  chlorophyll: "chlorophyll",
  sandrush: "sand-rush",
  slushrush: "slush-rush",
  surgesurfer: "surge-surfer",
  unburden: "unburden",
};

export function buildPokedexIndex(pokedex: Pokemon[]): PokedexIndex {
  const index = new Map<string, Pokemon>();
  for (const entry of pokedex) {
    index.set(canonicalSpeciesId(entry.name), entry);
    index.set(entry.id, entry);
  }
  return index;
}

export function findPokedexEntry(
  index: PokedexIndex,
  species: string,
): Pokemon | undefined {
  const direct = index.get(canonicalSpeciesId(species));
  if (direct) return direct;
  const base = species.split("-")[0];
  return base ? index.get(canonicalSpeciesId(base)) : undefined;
}

/**
 * Localized names from the translation table, plus their English canonical
 * value. Imported Showdown exports already use English, but teams built or
 * pasted in another language must still reach `@smogon/calc`.
 */
export function buildMoveIndex(
  table: TranslationTable | undefined,
): MoveIndex {
  const index = new Map<string, string>();
  if (!table) return index;
  for (const [key, entry] of Object.entries(table.moves)) {
    if (!entry?.en) continue;
    index.set(key, entry.en);
    index.set(canonicalSpeciesId(entry.en), entry.en);
    for (const localized of [entry.es, entry.fr, entry.it, entry.pt]) {
      if (localized) index.set(canonicalSpeciesId(localized), entry.en);
    }
  }
  return index;
}

function overridesFor(entry: Pokemon): SpecieOverrides {
  return {
    name: entry.name as SpecieOverrides["name"],
    baseSpecies: entry.name as SpecieOverrides["baseSpecies"],
    types: entry.types as SpecieOverrides["types"],
    baseStats: {
      hp: entry.base_stats.hp,
      atk: entry.base_stats.atk,
      def: entry.base_stats.def,
      spa: entry.base_stats.spa,
      spd: entry.base_stats.spd,
      spe: entry.base_stats.spe,
    },
    abilities: Object.fromEntries(
      entry.abilities.map((ability, index) => [index, ability]),
    ) as SpecieOverrides["abilities"],
    // Champions forms (Megas, new species) are absent from gen 9. Weight only
    // matters for Grass Knot / Heat Crash; 50 kg is a neutral placeholder.
    weightkg: 50,
  };
}

/**
 * Builds the calculator Pokémon, retrying with Pokédex overrides when the gen 9
 * dex does not know the species. That is the difference between a real matchup
 * and the "all 0%" matrix the Lab used to show for Champions Megas.
 */
export function toCalcPokemon(
  member: TeamMember,
  mode: "champions" | "classic",
  index: PokedexIndex,
): CalcMember {
  if (!member.species.trim()) {
    return { pokemon: null, error: "species", overridden: false };
  }
  const evs =
    mode === "champions" ? statPointsToEvs(member.stat_points) : member.evs;
  const options = {
    level: member.level || 50,
    item: member.item ?? undefined,
    ability: member.ability ?? undefined,
    nature: (member.nature ?? undefined) as string | undefined,
    evs,
  };

  try {
    const pokemon = new CalcPokemon(GEN, member.species, options);
    if (Number.isFinite(pokemon.stats.hp) && pokemon.stats.hp > 0) {
      return { pokemon, error: null, overridden: false };
    }
  } catch {
    // Fall through to the Pokédex override.
  }

  const entry = findPokedexEntry(index, member.species);
  if (!entry) {
    return { pokemon: null, error: "species", overridden: false };
  }

  try {
    const pokemon = new CalcPokemon(GEN, member.species, {
      ...options,
      overrides: overridesFor(entry),
    });
    if (Number.isFinite(pokemon.stats.hp) && pokemon.stats.hp > 0) {
      return { pokemon, error: null, overridden: true };
    }
  } catch {
    // The species stays unknown; the caller renders "—", never 0%.
  }
  return { pokemon: null, error: "species", overridden: true };
}

export function resolveMoveName(raw: string, index: MoveIndex): string | null {
  const candidate = raw.split("/")[0]?.trim();
  if (!candidate) return null;
  return index.get(canonicalSpeciesId(candidate)) ?? candidate;
}

function damageRolls(damage: number | number[] | unknown[]): number[] {
  if (typeof damage === "number") return [damage];
  if (!Array.isArray(damage)) return [];
  return (damage as unknown[])
    .flat(2)
    .filter((value): value is number => typeof value === "number");
}

export function koLabel(pct: number | null): string | null {
  if (pct === null || pct <= 0) return null;
  if (pct >= 100) return "KO";
  const hits = Math.ceil(100 / pct);
  return hits <= 4 ? `${hits}HKO` : null;
}

function withAtkStage<T>(
  pokemon: CalcPokemon,
  stage: number,
  run: () => T,
): T {
  if (!stage) return run();
  const original = pokemon.boosts.atk;
  pokemon.boosts.atk = Math.max(-6, Math.min(6, original + stage));
  try {
    return run();
  } finally {
    pokemon.boosts.atk = original;
  }
}

/**
 * Best damaging move from one side's set. Status moves and unknown moves are
 * skipped, and "no data" is reported separately from a real 0% roll.
 */
export function bestDamage(
  attacker: CalcPokemon,
  defender: CalcPokemon,
  moves: string[],
  field: Field,
  moveIndex: MoveIndex,
  mode: DamageMode = "max",
  crit = false,
  attackerAtkStage = 0,
): DamageResult {
  const useful = moves.filter((move) => move.trim().length > 0);
  if (useful.length === 0) {
    return {
      pct: null,
      move: null,
      moveType: null,
      state: "no-moves",
      ko: null,
    };
  }

  return withAtkStage(attacker, attackerAtkStage, () => {
    let best: DamageResult = {
      pct: null,
      move: null,
      moveType: null,
      state: "no-damage",
      ko: null,
    };
    let recognized = 0;
    let damaging = 0;

    for (const raw of useful) {
    const name = resolveMoveName(raw, moveIndex);
    if (!name || !GEN.moves.get(toID(name))) continue;
    let move: CalcMove;
    try {
      move = new CalcMove(GEN, name, { isCrit: crit });
    } catch {
      continue;
    }
    recognized += 1;
    if (move.category === "Status") continue;
    damaging += 1;
    try {
      const result = calculate(GEN, attacker, defender, move, field);
      const rolls = damageRolls(result.damage);
      if (rolls.length === 0) continue;
      const max = Math.max(...rolls);
      const value =
        mode === "average"
          ? rolls.reduce((sum, roll) => sum + roll, 0) / rolls.length
          : max;
      const hp = defender.maxHP();
      const pct = hp > 0 ? (value / hp) * 100 : 0;
      const state: DamageState = max === 0 ? "immune" : "ok";
      if (
        best.pct === null ||
        state === "ok" ||
        (best.state === "immune" && state === "immune" && pct > best.pct)
      ) {
        if (best.pct === null || pct > best.pct) {
          best = {
            pct,
            move: move.name,
            moveType: move.type as PokemonType,
            state,
            ko: koLabel(pct),
          };
        }
      }
    } catch {
      // Illegal move for this format/species: skip it, never show 0% as real.
    }
  }

  if (recognized === 0) {
    return { ...best, pct: null, state: "unknown", ko: null };
  }
  if (damaging === 0) {
    return { ...best, pct: null, state: "no-damage", ko: null };
  }
    if (best.pct === null) {
      return { ...best, pct: null, state: "unknown", ko: null };
    }
    return best;
  });
}

export function speedFor(
  pokemon: CalcPokemon,
  member: TeamMember,
  field: LabFieldState,
  side: "mine" | "rival",
): number {
  const ability =
    SPEED_ABILITY_IDS[canonicalSpeciesId(member.ability ?? "")] ?? null;
  const item = canonicalSpeciesId(member.item ?? "");
  return effectiveSpeed(pokemon.stats.spe, {
    tailwind: side === "mine" ? field.tailwindMine : field.tailwindRival,
    choiceScarf: item === "choicescarf",
    ironBall: item === "ironball",
    ability,
    weather: field.weather
      ? (field.weather.toLowerCase() as "sun" | "rain" | "sand" | "snow")
      : null,
    terrain: field.terrain === "Electric" ? "electric" : null,
    unburden:
      (side === "mine" ? field.unburdenMine : field.unburdenRival) &&
      ability === "unburden",
  });
}

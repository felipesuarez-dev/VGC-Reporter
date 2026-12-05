import { calculate, Field, Generations, Move as CalcMove, Pokemon as CalcPokemon } from "@smogon/calc";
import { SP_MAX_PER_STAT, SP_MAX_TOTAL, statPointsToEvs } from "../champions";
import type { Nature, StatPointSpread } from "../types";

const GEN = Generations.get(9);

export interface SurvivalSplit {
  hp: number;
  def: number;
  total: number;
}

/**
 * Cheapest HP + defense stat points that satisfy `survives`, which must be
 * monotonic (more points never hurt). For each HP value a binary search finds
 * the least defense: ~33 × 6 checks instead of 33². On equal cost the split
 * with more HP wins, since HP also guards against the other attack side.
 */
export function cheapestSurvival(
  survives: (hp: number, def: number) => boolean,
  budget: number,
): SurvivalSplit | null {
  let best: SurvivalSplit | null = null;
  for (let hp = 0; hp <= Math.min(SP_MAX_PER_STAT, budget); hp += 1) {
    const cap = Math.min(SP_MAX_PER_STAT, budget - hp);
    if (!survives(hp, cap)) continue;
    let lo = 0;
    let hi = cap;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (survives(hp, mid)) hi = mid;
      else lo = mid + 1;
    }
    const total = hp + lo;
    if (!best || total <= best.total) best = { hp, def: lo, total };
  }
  return best;
}

export interface SurvivalDefender {
  species: string;
  item: string | null;
  ability: string | null;
  nature: Nature | null;
  stat_points: StatPointSpread;
}

/**
 * Least HP and Defense (or Special Defense) stat points the defender needs to
 * survive every roll of `move`. The defender's other stat points stay; the
 * budget is what they leave of the 66. `null` when no split survives.
 */
export function survivalSpread(
  attacker: CalcPokemon,
  defender: SurvivalDefender,
  moveName: string,
  field: Field,
): (SurvivalSplit & { stat: "def" | "spd" }) | null {
  const move = new CalcMove(GEN, moveName);
  if (move.category === "Status") return null;
  const stat: "def" | "spd" =
    move.overrideDefensiveStat === "def" || (move.category === "Physical" && !move.overrideDefensiveStat)
      ? "def"
      : "spd";
  const others = defender.stat_points;
  const spent = Object.entries(others)
    .filter(([key]) => key !== "hp" && key !== stat)
    .reduce((sum, [, value]) => sum + value, 0);
  const survives = (hp: number, def: number) => {
    const target = new CalcPokemon(GEN, defender.species, {
      level: 50,
      item: defender.item ?? undefined,
      ability: defender.ability ?? undefined,
      nature: defender.nature ?? undefined,
      evs: statPointsToEvs({ ...others, hp, [stat]: def }),
    });
    const result = calculate(GEN, attacker, target, move, field);
    const rolls = (Array.isArray(result.damage) ? result.damage.flat(2) : [result.damage]) as number[];
    return Math.max(...rolls) < target.maxHP();
  };
  const split = cheapestSurvival(survives, SP_MAX_TOTAL - spent);
  return split ? { ...split, stat } : null;
}

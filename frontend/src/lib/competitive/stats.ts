import { NATURE_EFFECTS } from "../natures";
import type { Nature } from "../types";

export type StatKey = "hp" | "atk" | "def" | "spa" | "spd" | "spe";

export const STAT_KEYS: StatKey[] = ["hp", "atk", "def", "spa", "spd", "spe"];

export type StatSpread = Record<StatKey, number>;

/**
 * Champions final stat at level 50.
 *
 * HP uses the flat `base + 75 + SP` formula (level 50, 31 IVs, 0 EV); every
 * other stat uses `floor((base + 20 + SP) × nature)`. SP are the Champions
 * stat points (0–32), not mainline EVs.
 */
export function finalStat(
  stat: StatKey,
  base: number,
  sp: number,
  nature?: Nature | string | null,
): number {
  const points = Math.max(0, Math.min(32, Math.round(sp)));
  if (stat === "hp") {
    if (base === 1) return 1; // Shedinja
    return base + 75 + points;
  }
  return Math.floor((base + 20 + points) * natureMultiplier(nature, stat));
}

export function natureMultiplier(
  nature: Nature | string | null | undefined,
  stat: Exclude<StatKey, "hp"> | StatKey,
): number {
  if (!nature || stat === "hp") return 1;
  const effect = NATURE_EFFECTS.find((entry) => entry.nature === nature);
  if (!effect) return 1;
  if (effect.up === stat) return 1.1;
  if (effect.down === stat) return 0.9;
  return 1;
}

/** A speed-boosting nature that does not lower the species' better attack. */
export function speedNatureFor(stats: { atk: number; spa: number }): Nature {
  return stats.atk >= stats.spa ? "Jolly" : "Timid";
}

/** A speed-lowering nature that protects the species' better attack. */
export function slowNatureFor(stats: { atk: number; spa: number }): Nature {
  return stats.atk >= stats.spa ? "Brave" : "Quiet";
}

export function finalStats(
  base: StatSpread,
  sp: Partial<StatSpread>,
  nature?: Nature | string | null,
): StatSpread {
  const out = {} as StatSpread;
  for (const stat of STAT_KEYS) {
    out[stat] = finalStat(stat, base[stat], sp[stat] ?? 0, nature);
  }
  return out;
}

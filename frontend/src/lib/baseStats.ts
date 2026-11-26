export type BaseStatKey = "hp" | "atk" | "def" | "spa" | "spd" | "spe";

/** Canonical order, used to break ties so the result is deterministic. */
export const BASE_STAT_ORDER: BaseStatKey[] = [
  "hp",
  "atk",
  "def",
  "spa",
  "spd",
  "spe",
];

export interface StatHighlight {
  high: BaseStatKey[];
  low: BaseStatKey[];
}

const NONE: StatHighlight = { high: [], low: [] };

/**
 * Picks the two highest and the two lowest base stats.
 *
 * Rules:
 * - fewer than four stats, or fewer than two distinct values: nothing to
 *   highlight (everything would be "both");
 * - ties break by the canonical order, so the result never depends on the
 *   iteration order of the payload;
 * - with four or more stats the two groups cannot overlap.
 */
export function highlightStats(
  stats: Partial<Record<BaseStatKey, number>>,
): StatHighlight {
  const keys = BASE_STAT_ORDER.filter(
    (key) => typeof stats[key] === "number" && Number.isFinite(stats[key]),
  );
  if (keys.length < 4) return NONE;

  const values = keys.map((key) => stats[key] as number);
  if (new Set(values).size < 2) return NONE;

  const byValueDesc = [...keys].sort((a, b) => {
    const diff = (stats[b] as number) - (stats[a] as number);
    return diff !== 0 ? diff : BASE_STAT_ORDER.indexOf(a) - BASE_STAT_ORDER.indexOf(b);
  });
  const byValueAsc = [...keys].sort((a, b) => {
    const diff = (stats[a] as number) - (stats[b] as number);
    return diff !== 0 ? diff : BASE_STAT_ORDER.indexOf(a) - BASE_STAT_ORDER.indexOf(b);
  });

  return { high: byValueDesc.slice(0, 2), low: byValueAsc.slice(0, 2) };
}

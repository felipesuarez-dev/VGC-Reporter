import { canonicalSpeciesId } from "../types";
import type { CoreUsage } from "../types";

export type CoreSort = "usage" | "win_rate" | "top8" | "score";

export interface CoreRow extends CoreUsage {
  size: number;
  sourceId: string;
}

/** Stable identity: the same core listed in another order is the same core. */
export function coreKey(members: string[]): string {
  return members
    .map(canonicalSpeciesId)
    .filter(Boolean)
    .sort()
    .join("|");
}

export function coresForSize(cores: CoreRow[], size: number): CoreRow[] {
  return cores.filter((core) => core.size === size);
}

/**
 * Minimum sample filter. MetaVGC does not publish a team count, so its cores
 * (teams === 0) are kept: the filter only applies to sources that do publish
 * one, rather than silently hiding a whole provider.
 */
export function withMinimumTeams(cores: CoreRow[], minTeams: number): CoreRow[] {
  return cores.filter((core) => core.teams === 0 || core.teams >= minTeams);
}

export function sortCores(cores: CoreRow[], by: CoreSort): CoreRow[] {
  const value = (core: CoreRow): number => {
    switch (by) {
      case "win_rate":
        return core.win_rate ?? -1;
      case "top8":
        return core.top8 ?? -1;
      case "score":
        return core.score ?? -1;
      default:
        return core.usage_percent;
    }
  };
  return [...cores].sort(
    (a, b) => value(b) - value(a) || a.members.join().localeCompare(b.members.join()),
  );
}

/** Deduplicate cores by member set, keeping the one with the largest sample. */
export function dedupeCores(cores: CoreRow[]): CoreRow[] {
  const byKey = new Map<string, CoreRow>();
  for (const core of cores) {
    const key = coreKey(core.members);
    const current = byKey.get(key);
    if (
      !current ||
      core.teams > current.teams ||
      (core.teams === current.teams &&
        core.usage_percent > current.usage_percent)
    ) {
      byKey.set(key, core);
    }
  }
  return [...byKey.values()];
}

export function groupCoresBySource(cores: CoreRow[]): Map<string, CoreRow[]> {
  const out = new Map<string, CoreRow[]>();
  for (const core of cores) {
    const list = out.get(core.sourceId) ?? [];
    list.push(core);
    out.set(core.sourceId, list);
  }
  return out;
}

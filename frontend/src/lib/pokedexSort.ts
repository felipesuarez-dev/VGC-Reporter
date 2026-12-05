import { isAllowedName } from "./types";

export type PokedexSort = "regulation" | "usage" | "generation" | "alphabetical";

function usageKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function byUsage<T extends { name: string }>(usage: ReadonlyMap<string, number>) {
  return (a: T, b: T) => {
    const ua = usage.get(usageKey(a.name)) ?? -1;
    const ub = usage.get(usageKey(b.name)) ?? -1;
    return ub - ua || a.name.localeCompare(b.name);
  };
}

/**
 * Orders the Pokédex grid. `regulation` is a filter as well as an order: only
 * the species eligible in the regulation in force, most used first. Until its
 * allow-list arrives (`allowed === null`) it shows nothing rather than the
 * whole dex, which would read as "everything is eligible".
 */
export function sortPokedex<T extends { name: string; num: number }>(
  list: readonly T[],
  sort: PokedexSort,
  usage: ReadonlyMap<string, number>,
  allowed: ReadonlySet<string> | null,
): T[] {
  if (sort === "regulation") {
    if (!allowed || allowed.size === 0) return [];
    return list.filter((p) => isAllowedName(p.name, allowed)).sort(byUsage(usage));
  }
  const out = [...list];
  if (sort === "alphabetical") out.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === "usage") out.sort(byUsage(usage));
  else out.sort((a, b) => a.num - b.num || a.name.localeCompare(b.name));
  return out;
}

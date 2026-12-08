import { canonicalSpeciesId } from "./types";

/** Settings key; listed in the Sync whitelist so the box travels between devices. */
export const OWNED_SPECIES_KEY = "owned_species";

/** A Mega Evolves from its base in battle, so owning the base is enough. */
function ownedKey(species: string): string {
  return canonicalSpeciesId(species.replace(/-Mega(-[XYZ])?$/i, ""));
}

export function parseOwned(raw: string | null | undefined): Set<string> {
  if (!raw) return new Set();
  try {
    const list: unknown = JSON.parse(raw);
    return new Set(Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : []);
  } catch {
    return new Set();
  }
}

export function serializeOwned(owned: ReadonlySet<string>): string {
  return JSON.stringify([...owned].sort());
}

export function isOwned(species: string, owned: ReadonlySet<string>): boolean {
  return owned.has(ownedKey(species));
}

export function toggleOwned(owned: ReadonlySet<string>, species: string): Set<string> {
  const next = new Set(owned);
  const key = ownedKey(species);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function canBuild(species: readonly string[], owned: ReadonlySet<string>): boolean {
  return species.every((name) => isOwned(name, owned));
}

export interface BoxEntry<P> {
  pokemon: P;
  legal: boolean;
}

/**
 * The box as Pokédex entries, base forms only (a Mega counts through its
 * base), sorted by name. `allowed` is the regulation's allow-list; null when
 * it is not loaded yet, which shows every entry as legal-unknown (false).
 */
export function boxEntries<P extends { name: string }>(
  pokedex: readonly P[],
  owned: ReadonlySet<string>,
  allowed: readonly string[] | null,
): BoxEntry<P>[] {
  const allowedKeys = allowed ? new Set(allowed.map(canonicalSpeciesId)) : null;
  const seen = new Set<string>();
  const out: BoxEntry<P>[] = [];
  for (const pokemon of pokedex) {
    const key = canonicalSpeciesId(pokemon.name);
    if (!owned.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ pokemon, legal: allowedKeys?.has(key) ?? false });
  }
  return out.sort((a, b) => a.pokemon.name.localeCompare(b.pokemon.name));
}

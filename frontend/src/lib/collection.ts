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

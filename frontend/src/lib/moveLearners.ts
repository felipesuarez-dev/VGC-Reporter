import { canonicalSpeciesId } from "./types";

const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Learnset ids to try: Megas and cosmetic formes have none of their own and
 * know the base form's moves (mirrors `learnset_candidates` in Rust).
 */
export function learnsetIds(species: string): string[] {
  const full = key(species);
  const out = [full];
  const mega = /(megax|megay|megaz|mega)$/.exec(full);
  if (mega && full.length > mega[0].length) out.push(full.slice(0, -mega[0].length));
  const dash = species.indexOf("-");
  if (dash > 0) out.push(key(species.slice(0, dash)));
  return [...new Set(out)];
}

/**
 * Pokédex entries that learn `move`, sorted by name. `index` maps a move id to
 * the Pokémon ids that learn it (same index the Pokédex move filter uses).
 * With `allowed`, only species legal in that regulation are kept.
 */
export function moveLearners<P extends { id: string; name: string }>(
  move: string,
  index: Record<string, string[]> | null,
  pokedex: readonly P[],
  allowed: readonly string[] | null,
): P[] {
  const ids = index?.[key(move)];
  if (!ids) return [];
  const learns = new Set(ids);
  const legal = allowed ? new Set(allowed.map(canonicalSpeciesId)) : null;
  return pokedex
    .filter((pokemon) => learnsetIds(pokemon.name).some((id) => learns.has(id)))
    .filter((pokemon) => !legal || legal.has(canonicalSpeciesId(pokemon.name)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

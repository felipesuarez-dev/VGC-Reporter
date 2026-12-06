import { canonicalSpeciesId, type Pokemon } from "./types";

/**
 * Finds a Pokédex entry from a loosely written species: any case, spaces for
 * dashes, and "Mega Heatran" / "Mega Charizard Y" for `Heatran-Mega` /
 * `Charizard-Mega-Y`. Models and pasted teams write all of these; an exact
 * match left the builder without a sprite.
 */
export function resolveSpecies(
  name: string | null | undefined,
  pokedex: readonly Pokemon[],
): Pokemon | undefined {
  const raw = (name ?? "").trim();
  if (!raw) return undefined;
  const exact = pokedex.find((p) => p.name === raw || p.id === raw);
  if (exact) return exact;
  const mega = raw.match(/^mega\s+(.+?)(?:\s+([xyz]))?$/i);
  const candidates = [raw, mega ? `${mega[1]}-Mega${mega[2] ? `-${mega[2]}` : ""}` : null]
    .filter((value): value is string => Boolean(value))
    .map(canonicalSpeciesId);
  return pokedex.find((p) => candidates.includes(canonicalSpeciesId(p.name)));
}

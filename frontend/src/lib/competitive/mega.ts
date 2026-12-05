import { isMegaForm } from "../regulations";
import { canonicalSpeciesId, type MegaStone } from "../types";

/** Canonical stone id → canonical species ids it evolves. */
export type MegaStoneIndex = ReadonlyMap<string, ReadonlySet<string>>;

export function buildMegaStoneIndex(stones: readonly MegaStone[]): MegaStoneIndex {
  const index = new Map<string, Set<string>>();
  for (const stone of stones) {
    const key = canonicalSpeciesId(stone.item);
    const species = index.get(key) ?? new Set<string>();
    species.add(canonicalSpeciesId(stone.species));
    index.set(key, species);
  }
  return index;
}

export function stoneMatchesHolder(
  item: string,
  species: string,
  index: MegaStoneIndex,
): boolean {
  const holders = index.get(canonicalSpeciesId(item));
  return Boolean(holders?.has(canonicalSpeciesId(species)));
}

/**
 * True when this member will Mega Evolve: it is already a Mega forme, or it
 * holds the stone of its own species. Name heuristics are wrong both ways
 * (Eviolite ends in "-ite", Meganium contains "mega"), so only the stone data
 * from Showdown decides.
 */
export function isMegaHolder(
  member: { species: string; item: string | null | undefined },
  index: MegaStoneIndex,
): boolean {
  if (isMegaForm(member.species)) return true;
  return member.item ? stoneMatchesHolder(member.item, member.species, index) : false;
}

/**
 * Members holding a Mega Stone that is not theirs. Legal in game, but the
 * holder never Mega Evolves, which is almost always a slip worth flagging.
 */
export function strayMegaStones<T extends { species: string; item: string | null | undefined }>(
  members: readonly T[],
  index: MegaStoneIndex,
): { species: string; item: string }[] {
  return members.flatMap((member) => {
    const item = member.item;
    if (!item || !index.has(canonicalSpeciesId(item))) return [];
    if (isMegaForm(member.species) || stoneMatchesHolder(item, member.species, index)) return [];
    return [{ species: member.species, item }];
  });
}

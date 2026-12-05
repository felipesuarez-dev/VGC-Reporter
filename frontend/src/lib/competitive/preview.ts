import { canonicalSpeciesId, type PokemonUsage } from "../types";
import type { MatchupCell, MatchupMember } from "./matchup";
import { scoreCandidates } from "./matchup";
import type { MegaStoneIndex } from "./mega";
import { selectPlan, type TeamPlan } from "./plan";

const FLIP: Record<MatchupCell["order"], MatchupCell["order"]> = {
  first: "second",
  second: "first",
  tie: "tie",
};

/** The same matrix seen from the other side: rows become the rival. */
export function transposeMatrix(matrix: readonly MatchupCell[][]): MatchupCell[][] {
  const cols = matrix[0]?.length ?? 0;
  return Array.from({ length: cols }, (_, col) =>
    matrix.map((row) => {
      const cell = row[col];
      return {
        out: cell.incoming,
        outMove: cell.incomingMove,
        outState: cell.incomingState,
        outKo: cell.incomingKo,
        incoming: cell.out,
        incomingMove: cell.outMove,
        incomingState: cell.outState,
        incomingKo: cell.outKo,
        order: FLIP[cell.order],
      };
    }),
  );
}

/** Points per usage percent: a staple is likelier to be brought. */
const USAGE_WEIGHT = 0.5;
/** Points per average co-usage percent with the rest of the six. */
const SYNERGY_WEIGHT = 0.3;

/**
 * Likely bring-4 and leads of a rival six, as in team preview. Combines how
 * each rival member fares against our team (the Lab plan score, from their
 * side), how common it is in the meta and how often it is paired with the
 * other five. A heuristic estimate, not a read of the opponent.
 */
export function predictRivalBring(
  rival: readonly MatchupMember[],
  ourVsRival: readonly MatchupCell[][],
  meta: readonly PokemonUsage[],
  megaStones: MegaStoneIndex,
): TeamPlan {
  const bySpecies = new Map(meta.map((entry) => [canonicalSpeciesId(entry.species), entry]));
  const keys = rival.map((entry) => canonicalSpeciesId(entry.member.species));
  const base = scoreCandidates(rival, transposeMatrix(ourVsRival), megaStones);
  return selectPlan(
    base.map((candidate, index) => {
      const usage = bySpecies.get(keys[index]);
      const mates = new Map(
        (usage?.top_teammates ?? []).map((mate) => [canonicalSpeciesId(mate.name), mate.usage_percent]),
      );
      const others = keys.filter((_, i) => i !== index);
      const synergy = others.length
        ? others.reduce((sum, key) => sum + (mates.get(key) ?? 0), 0) / others.length
        : 0;
      return {
        ...candidate,
        score:
          candidate.score +
          (usage?.usage_percent ?? 0) * USAGE_WEIGHT +
          synergy * SYNERGY_WEIGHT,
      };
    }),
  );
}

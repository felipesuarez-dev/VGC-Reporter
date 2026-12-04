export interface PlanCandidate {
  id: string;
  score: number;
  /** A Mega may only be brought once; extras are flex options, not leads. */
  mega?: boolean;
}

export interface TeamPlan {
  picks: string[];
  leads: string[];
  /** Candidates left out, highest score first. */
  reserves: string[];
}

/**
 * Pick the four to bring and the two leads from a scored list.
 *
 * Only one Mega can mega-evolve per battle, so at most one Mega enters the
 * four; a second Mega stays as a reserve even if it scores higher than a
 * non-Mega. Leads are simply the two best picks.
 */
export function selectPlan(
  candidates: PlanCandidate[],
  opts: { size?: number; leads?: number } = {},
): TeamPlan {
  const size = opts.size ?? 4;
  const leadCount = opts.leads ?? 2;
  const sorted = [...candidates].sort(
    (a, b) => b.score - a.score || a.id.localeCompare(b.id),
  );
  const picks: PlanCandidate[] = [];
  const reserves: PlanCandidate[] = [];
  let megaTaken = false;
  for (const candidate of sorted) {
    if (picks.length < size) {
      if (candidate.mega) {
        if (megaTaken) {
          reserves.push(candidate);
          continue;
        }
        megaTaken = true;
      }
      picks.push(candidate);
    } else {
      reserves.push(candidate);
    }
  }
  return {
    picks: picks.map((c) => c.id),
    leads: picks.slice(0, Math.min(leadCount, picks.length)).map((c) => c.id),
    reserves: reserves.map((c) => c.id),
  };
}

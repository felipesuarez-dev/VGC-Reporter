export interface PlanCandidate {
  id: string;
  score: number;
  /** Turn-1 value; defaults to `score`. */
  leadScore?: number;
  /** Loses turn 1 to a likely rival lead: never picked as a lead if avoidable. */
  leadBlocked?: boolean;
  /** Rivals it KOs before they act / rivals that KO it before it acts. */
  beats?: string[];
  threats?: string[];
  /** A Mega may only be brought once; extras are flex options, not leads. */
  mega?: boolean;
}

export interface TeamPlan {
  picks: string[];
  leads: string[];
  /** Candidates left out, highest score first. */
  reserves: string[];
  /** Why each pick is there, for the plan panel. */
  reasons?: Record<string, { beats: string[]; threats: string[] }>;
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
  // Leads: the best turn-1 members among the picks, skipping the ones a
  // likely rival lead KOs before they move, unless no safe pick is left.
  const byLead = [...picks].sort(
    (a, b) => (b.leadScore ?? b.score) - (a.leadScore ?? a.score) || a.id.localeCompare(b.id),
  );
  const safe = byLead.filter((c) => !c.leadBlocked);
  const leads = [...safe, ...byLead.filter((c) => c.leadBlocked)].slice(0, Math.min(leadCount, picks.length));
  const reasons = Object.fromEntries(
    picks.map((c) => [c.id, { beats: c.beats ?? [], threats: c.threats ?? [] }]),
  );
  return {
    picks: picks.map((c) => c.id),
    leads: leads.map((c) => c.id),
    reserves: reserves.map((c) => c.id),
    reasons,
  };
}

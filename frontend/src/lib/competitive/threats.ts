import { Generations, toID } from "@smogon/calc";
import type { Nature, PokemonUsage, TeamMember } from "../types";
import { emptyTeamMember } from "../types";
import type { MatchupCell } from "./matchup";

const GEN = Generations.get(9);

const PHYSICAL_NATURES = new Set(["Adamant", "Jolly", "Brave", "Lonely", "Naughty"]);
const SPECIAL_NATURES = new Set(["Modest", "Timid", "Quiet", "Mild", "Rash"]);

function physicalLeaning(moves: string[], nature: string | null): boolean {
  if (nature && PHYSICAL_NATURES.has(nature)) return true;
  if (nature && SPECIAL_NATURES.has(nature)) return false;
  let physical = 0;
  let special = 0;
  for (const name of moves) {
    const category = GEN.moves.get(toID(name))?.category;
    if (category === "Physical") physical += 1;
    else if (category === "Special") special += 1;
  }
  return physical >= special;
}

/**
 * The most common build of a meta species, from the merged usage data:
 * top moveset (or top four moves), item, ability and nature. Usage data has
 * no SP spreads, so the spread is the standard bulky-offence one (32 HP,
 * 32 in the attacking stat, 2 Speed). Always an estimate, never a real sheet.
 */
export function estimatedMember(usage: PokemonUsage): TeamMember {
  const moves =
    usage.common_movesets[0]?.moves.slice(0, 4) ??
    usage.top_moves.slice(0, 4).map((move) => move.name);
  const nature = (usage.top_natures[0]?.name ?? null) as Nature | null;
  const physical = physicalLeaning(moves, nature);
  return {
    ...emptyTeamMember(usage.species),
    item: usage.top_items[0]?.name ?? null,
    ability: usage.top_abilities[0]?.name ?? null,
    nature,
    moves,
    stat_points: {
      hp: 32,
      atk: physical ? 32 : 0,
      def: 0,
      spa: physical ? 0 : 32,
      spd: 0,
      spe: 2,
    },
  };
}

/** The `count` most used species of the meta as a team of estimated sets. */
export function buildThreatTeam(
  meta: readonly PokemonUsage[],
  count: number,
  exclude: ReadonlySet<string> = new Set(),
): TeamMember[] {
  return [...meta]
    .sort((a, b) => b.usage_percent - a.usage_percent)
    .filter((entry) => !exclude.has(entry.species))
    .slice(0, count)
    .map(estimatedMember);
}

export interface ThreatReport {
  species: string;
  /** Most damage this threat deals to any of our members (% HP, capped). */
  worstHit: number;
  /** Best damage any of our members deals back (% HP, capped). */
  bestAnswer: number;
  /** How many of our members it outpaces. */
  outspeeds: number;
  /** No member deals at least half its HP: nothing on the team answers it. */
  unanswered: boolean;
}

const ANSWER_THRESHOLD = 50;
const cap = (value: number | null) => Math.min(100, value ?? 0);

/** Reads a team-vs-threats matrix column by column (one column per threat). */
export function threatReports(
  threats: readonly TeamMember[],
  matrix: readonly MatchupCell[][],
): ThreatReport[] {
  return threats
    .map((threat, col) => {
      const column = matrix.map((row) => row[col]).filter(Boolean);
      const bestAnswer = Math.max(0, ...column.map((cell) => cap(cell.out)));
      return {
        species: threat.species,
        worstHit: Math.max(0, ...column.map((cell) => cap(cell.incoming))),
        bestAnswer,
        outspeeds: column.filter((cell) => cell.order === "second").length,
        unanswered: bestAnswer < ANSWER_THRESHOLD,
      };
    })
    .sort(
      (a, b) =>
        Number(b.unanswered) - Number(a.unanswered) ||
        b.worstHit - b.bestAnswer - (a.worstHit - a.bestAnswer),
    );
}

export interface CounterReport {
  species: string;
  /** Damage the counter deals to the target (% HP, capped). */
  dealt: number;
  /** Damage it takes back from the target (% HP, capped). */
  taken: number;
  movesFirst: boolean;
  score: number;
}

/**
 * Ranks meta species by how well they beat `target`. Input is a one-row
 * matrix: the target (row) against each candidate (column), so `incoming` is
 * what the candidate deals to the target.
 */
export function counterReports(
  candidates: readonly TeamMember[],
  row: readonly MatchupCell[],
  limit = 5,
): CounterReport[] {
  return candidates
    .map((candidate, col) => {
      const cell = row[col];
      const dealt = cap(cell?.incoming ?? null);
      const taken = cap(cell?.out ?? null);
      const movesFirst = cell?.order === "second";
      return {
        species: candidate.species,
        dealt,
        taken,
        movesFirst,
        score: dealt - taken * 0.8 + (movesFirst ? 15 : 0),
      };
    })
    .filter((report) => report.dealt > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

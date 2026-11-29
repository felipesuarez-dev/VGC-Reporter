import {
  defensiveMultiplier,
  weaknessesOf,
  offensiveCoverage,
} from "../typeChart";
import { canonicalSpeciesId } from "../types";
import type { Pokemon, PokemonType, TeamMember } from "../types";

export interface TeamCoverage {
  /** Type → number of members weak to it. */
  weak: Record<string, number>;
  /** Type → number of members resisting it. */
  resist: Record<string, number>;
  /** Three or more team members share this weakness. */
  sharedWeaknesses: PokemonType[];
  /** Types no member's STAB hits for 2×. */
  offensiveGaps: PokemonType[];
  /** Types the team has no resistance or immunity to. */
  unprotected: PokemonType[];
}

const ALL_TYPES: PokemonType[] = [
  "Normal", "Fire", "Water", "Electric", "Grass", "Ice", "Fighting",
  "Poison", "Ground", "Flying", "Psychic", "Bug", "Rock", "Ghost",
  "Dragon", "Dark", "Steel", "Fairy",
];

function findMon(member: TeamMember, pokedex: Pokemon[]): Pokemon | undefined {
  const key = canonicalSpeciesId(member.species);
  return pokedex.find(
    (p) => p.id === member.species || canonicalSpeciesId(p.name) === key,
  );
}

export function analyzeTeamCoverage(
  members: TeamMember[],
  pokedex: Pokemon[],
): TeamCoverage {
  const weak: Record<string, number> = {};
  const resist: Record<string, number> = {};
  const covered = new Set<PokemonType>();

  for (const member of members.filter((m) => m.species.trim())) {
    const mon = findMon(member, pokedex);
    if (!mon) continue;
    for (const entry of weaknessesOf(mon.types)) {
      weak[entry.type] = (weak[entry.type] ?? 0) + 1;
    }
    for (const type of ALL_TYPES) {
      if (defensiveMultiplier(mon.types, type) < 1) {
        resist[type] = (resist[type] ?? 0) + 1;
      }
    }
    for (const type of offensiveCoverage(mon.types).weakTo) {
      covered.add(type);
    }
  }

  const sharedWeaknesses = ALL_TYPES.filter((type) => (weak[type] ?? 0) >= 3);
  const offensiveGaps = ALL_TYPES.filter((type) => !covered.has(type));
  const unprotected = ALL_TYPES.filter((type) => !(resist[type] > 0));
  return { weak, resist, sharedWeaknesses, offensiveGaps, unprotected };
}

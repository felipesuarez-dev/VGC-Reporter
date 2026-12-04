import type { OfficialTournamentUsage, PokemonUsage } from "./types";

export interface MetaMapPoint {
  species: string;
  /** Share of the tournament field that brought this species, 0..100. */
  share: number;
  /** Win rate across every team that ran the species, 0..100. */
  winRate: number;
  teams: number;
  spriteUrl: string;
}

interface Options {
  /** Smallest sample worth plotting. PokéBase uses 14 teams. */
  minTeams?: number;
  /** The map shows the most-used species, not the whole dex. */
  limit?: number;
}

export function winRate(
  wins: number,
  losses: number,
  ties: number,
): number | null {
  const total = wins + losses + ties;
  if (total <= 0) return null;
  return ((wins + ties * 0.5) / total) * 100;
}

/**
 * Global Meta Map: the existing usage snapshot already carries the share of
 * teams and the aggregated win rate, so no extra backend call is needed.
 */
export function buildMetaMapPointsFromUsage(
  usage: PokemonUsage[],
  options: Options = {},
): MetaMapPoint[] {
  const minTeams = options.minTeams ?? 14;
  const limit = options.limit ?? 28;
  return usage
    .filter(
      (entry) =>
        entry.count >= minTeams &&
        entry.win_rate !== null &&
        entry.usage_percent > 0,
    )
    .sort((left, right) => right.usage_percent - left.usage_percent)
    .slice(0, limit)
    .map((entry) => ({
      species: entry.species,
      share: entry.usage_percent,
      winRate: entry.win_rate ?? 0,
      teams: entry.count,
      spriteUrl: entry.sprite_url,
    }));
}

/**
 * Tournament Meta Map: PokéBase publishes `usage` with wins/losses/ties per
 * species. Ties count half, matching the source's methodology.
 */
export function buildMetaMapPointsFromTournament(
  usage: OfficialTournamentUsage[],
  totalTeams: number,
  options: Options = {},
): MetaMapPoint[] {
  const minTeams = options.minTeams ?? 14;
  const limit = options.limit ?? 28;
  if (totalTeams <= 0) return [];
  return usage
    .map((entry) => ({
      species: entry.species,
      share: (entry.teams / totalTeams) * 100,
      winRate: winRate(entry.wins, entry.losses, entry.ties) ?? 0,
      teams: entry.teams,
      spriteUrl: entry.sprite_url,
      hasRecord: entry.wins + entry.losses + entry.ties > 0,
    }))
    .filter((entry) => entry.hasRecord && entry.teams >= minTeams)
    .sort((left, right) => right.teams - left.teams)
    .slice(0, limit)
    .map(({ hasRecord: _hasRecord, ...point }) => point);
}

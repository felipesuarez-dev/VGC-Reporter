import type { Team } from "./types";

/**
 * My Teams order: favorites first, then the most recently edited. Mirrors the
 * SQL `ORDER BY favorite DESC, updated_at DESC` so the optimistic update and
 * the reloaded list agree.
 */
export function sortFavoritesFirst<T extends Pick<Team, "favorite" | "updated_at">>(teams: T[]): T[] {
  const time = (team: T) => (team.updated_at ? Date.parse(team.updated_at) : 0);
  return [...teams].sort(
    (a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || time(b) - time(a),
  );
}

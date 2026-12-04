import { describe, expect, it } from "vitest";
import {
  buildMetaMapPointsFromTournament,
  buildMetaMapPointsFromUsage,
  winRate,
} from "./metaMap";
import type { OfficialTournamentUsage, PokemonUsage } from "./types";

function usage(over: Partial<PokemonUsage>): PokemonUsage {
  return {
    species: "Rillaboom",
    usage_percent: 30,
    count: 100,
    top_items: [],
    top_moves: [],
    top_abilities: [],
    top_tera: [],
    top_teammates: [],
    top_natures: [],
    common_movesets: [],
    sprite_url: "",
    sprite_fallback_url: null,
    home_sprite_url: null,
    win_rate: 52,
    top_cut_rate: null,
    meta_score: null,
    tier: null,
    sources_covering: 1,
    ...over,
  };
}

function tournamentUsage(
  over: Partial<OfficialTournamentUsage>,
): OfficialTournamentUsage {
  return {
    slug: "rillaboom",
    species: "Rillaboom",
    teams: 20,
    wins: 8,
    losses: 2,
    ties: 0,
    in_cut: 0,
    best: null,
    sprite_url: "",
    ...over,
  };
}

describe("winRate", () => {
  it("counts ties as half and rejects empty records", () => {
    expect(winRate(8, 2, 0)).toBe(80);
    expect(winRate(8, 0, 2)).toBe(90);
    expect(winRate(0, 0, 0)).toBeNull();
  });
});

describe("buildMetaMapPointsFromUsage", () => {
  it("filters small samples and keeps the most used", () => {
    const points = buildMetaMapPointsFromUsage(
      [
        usage({ species: "A", usage_percent: 40, count: 40 }),
        usage({ species: "B", usage_percent: 30, count: 10 }),
        usage({ species: "C", usage_percent: 20, count: 20, win_rate: null }),
        usage({ species: "D", usage_percent: 10, count: 14 }),
      ],
      { minTeams: 14, limit: 1 },
    );
    expect(points).toHaveLength(1);
    expect(points[0].species).toBe("A");
  });
});

describe("buildMetaMapPointsFromTournament", () => {
  it("converts teams into share and ties into half a win", () => {
    const points = buildMetaMapPointsFromTournament(
      [
        tournamentUsage({ slug: "a", species: "A", teams: 20, wins: 8, losses: 0, ties: 2 }),
        tournamentUsage({ slug: "b", species: "B", teams: 10, wins: 5, losses: 5, ties: 0 }),
      ],
      100,
    );
    expect(points).toHaveLength(1);
    expect(points[0].share).toBe(20);
    expect(points[0].winRate).toBe(90);
  });

  it("drops species without match records or a valid field size", () => {
    const points = buildMetaMapPointsFromTournament(
      [
        tournamentUsage({ teams: 20, wins: 0, losses: 0, ties: 0 }),
        tournamentUsage({ species: "Small", teams: 3 }),
      ],
      0,
    );
    expect(points).toHaveLength(0);
  });
});

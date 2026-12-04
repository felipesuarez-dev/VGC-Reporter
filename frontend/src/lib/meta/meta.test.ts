import { describe, expect, it } from "vitest";
import { compareUsage } from "./compare";
import { coreKey, coresForSize, dedupeCores, sortCores, withMinimumTeams, type CoreRow } from "./cores";
import type { PokemonUsage, SourceView } from "../types";

function usage(species: string, pct: number, winRate: number | null = null): PokemonUsage {
  return {
    species,
    usage_percent: pct,
    count: Math.round(pct),
    sets: 0,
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
    win_rate: winRate,
    top_cut_rate: null,
    meta_score: null,
    tier: null,
    sources_covering: 1,
  };
}

function view(source: string, rows: PokemonUsage[]): SourceView {
  return {
    provenance: {
      source: source as SourceView["provenance"]["source"],
      declared_regulation: "M-C",
      matches_active_format: true,
      teams: 100,
      tournaments: 5,
      from_date: null,
      to_date: null,
      weight: 1,
      fetched_at: null,
      sample: null,
      warnings: [],
      available: true,
      role: "tournament",
    },
    usage: rows,
    cores: [],
  };
}

function core(members: string[], pct: number, teams = 10): CoreRow {
  return {
    members,
    teams,
    usage_percent: pct,
    win_rate: null,
    top8: null,
    score: null,
    size: members.length,
    sourceId: "infovgc",
  };
}

describe("compareUsage", () => {
  it("keeps sources side by side and flags a real disagreement", () => {
    const out = compareUsage([
      view("infovgc", [usage("Rillaboom", 44.3), usage("Sneasler", 37.3)]),
      view("labmaus", [usage("Rillaboom", 30.0), usage("Sneasler", 40.0)]),
    ]);
    expect(out.sources).toEqual(["infovgc", "labmaus"]);
    const rilla = out.rows.find((r) => r.species === "Rillaboom")!;
    expect(rilla.cells.infovgc.usage).toBe(44.3);
    expect(rilla.cells.labmaus.usage).toBe(30);
    expect(rilla.divergence).toBeCloseTo(14.3, 5);
    expect(out.diverging).toBe(1);
  });

  it("does not turn a missing cell into a zero", () => {
    const out = compareUsage([
      view("infovgc", [usage("Incineroar", 32.8)]),
      view("labmaus", [usage("Rillaboom", 30)]),
    ]);
    const incin = out.rows.find((r) => r.species === "Incineroar")!;
    expect(incin.cells.labmaus.usage).toBeNull();
    expect(incin.divergence).toBe(0);
  });

  it("never averages the columns", () => {
    const out = compareUsage([
      view("infovgc", [usage("Kingambit", 24.1)]),
      view("labmaus", [usage("Kingambit", 10)]),
    ]);
    const row = out.rows[0];
    expect(row.cells.infovgc.usage).toBe(24.1);
    expect(row.cells.labmaus.usage).toBe(10);
    expect(row).not.toHaveProperty("usage_percent");
  });

  it("respects a custom divergence threshold", () => {
    const out = compareUsage(
      [
        view("infovgc", [usage("Gholdengo", 20.9)]),
        view("labmaus", [usage("Gholdengo", 15)]),
      ],
      { divergencePct: 5 },
    );
    expect(out.diverging).toBe(1);
    expect(out.divergencePct).toBe(5);
  });
});

describe("cores", () => {
  it("identifies a core regardless of member order", () => {
    expect(coreKey(["Rillaboom", "Incineroar"])).toBe(
      coreKey(["Incineroar", "Rillaboom"]),
    );
  });

  it("filters by size and keeps MetaVGC cores without a team count", () => {
    const cores = [core(["A", "B"], 10), core(["A", "B", "C"], 9), core(["D", "E"], 8, 0)];
    expect(coresForSize(cores, 2)).toHaveLength(2);
    expect(withMinimumTeams(cores, 9)).toHaveLength(3);
  });

  it("sorts before truncating and dedupes by member set", () => {
    const cores = [core(["A", "B"], 5), core(["A", "B"], 15), core(["C", "D"], 10)];
    const sorted = sortCores(dedupeCores(cores), "usage");
    expect(sorted).toHaveLength(2);
    expect(sorted[0].usage_percent).toBe(15);
  });
});

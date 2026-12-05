import { describe, expect, it } from "vitest";
import type { PokemonUsage } from "../types";
import type { MatchupCell } from "./matchup";
import { buildThreatTeam, counterReports, estimatedMember, threatReports } from "./threats";

const entry = (name: string, usage_percent: number) => ({ name, usage_percent, count: 1 });

function usage(species: string, pct: number, over: Partial<PokemonUsage> = {}): PokemonUsage {
  return {
    species,
    usage_percent: pct,
    count: 10,
    top_items: [entry("Sitrus Berry", 50)],
    top_moves: [entry("Flare Blitz", 90), entry("Fake Out", 80), entry("Knock Off", 70), entry("Parting Shot", 60), entry("Protect", 10)],
    top_abilities: [entry("Intimidate", 99)],
    top_tera: [],
    top_teammates: [],
    top_natures: [entry("Adamant", 60)],
    common_movesets: [],
    ...over,
  } as PokemonUsage;
}

const cell = (out: number, incoming: number, order: MatchupCell["order"]): MatchupCell => ({
  out,
  outMove: "a",
  outState: "ok",
  outKo: null,
  incoming,
  incomingMove: "b",
  incomingState: "ok",
  incomingKo: null,
  order,
});

describe("estimatedMember", () => {
  it("takes the top moves, item, ability and nature", () => {
    const member = estimatedMember(usage("Incineroar", 40));
    expect(member.moves).toEqual(["Flare Blitz", "Fake Out", "Knock Off", "Parting Shot"]);
    expect(member.item).toBe("Sitrus Berry");
    expect(member.ability).toBe("Intimidate");
    expect(member.nature).toBe("Adamant");
  });

  it("prefers the most common full moveset", () => {
    const member = estimatedMember(
      usage("Incineroar", 40, {
        common_movesets: [{ moves: ["Fake Out", "Knock Off", "Will-O-Wisp", "Protect"], count: 5, usage_percent: 30 }],
      }),
    );
    expect(member.moves).toContain("Will-O-Wisp");
  });

  it("puts the 32 SP in the attacking stat the set uses (66 in total)", () => {
    const physical = estimatedMember(usage("Incineroar", 40));
    expect(physical.stat_points.atk).toBe(32);
    const special = estimatedMember(
      usage("Gholdengo", 30, {
        top_natures: [entry("Modest", 70)],
        top_moves: [entry("Make It Rain", 90), entry("Shadow Ball", 80)],
      }),
    );
    expect(special.stat_points.spa).toBe(32);
    const total = Object.values(special.stat_points).reduce((a, b) => a + b, 0);
    expect(total).toBe(66);
  });
});

describe("buildThreatTeam", () => {
  it("takes the most used species and skips the excluded ones", () => {
    const team = buildThreatTeam(
      [usage("A", 10), usage("B", 50), usage("C", 30), usage("D", 20)],
      2,
      new Set(["B"]),
    );
    expect(team.map((m) => m.species)).toEqual(["C", "D"]);
  });
});

describe("threatReports", () => {
  it("flags a threat nobody on the team can hit hard", () => {
    const threats = [usage("Wall", 30), usage("Glass", 20)].map(estimatedMember);
    const matrix = [
      [cell(20, 40, "second"), cell(90, 10, "first")],
      [cell(30, 30, "second"), cell(80, 10, "first")],
    ];
    const [first, second] = threatReports(threats, matrix);
    expect(first.species).toBe("Wall");
    expect(first.unanswered).toBe(true);
    expect(first.outspeeds).toBe(2);
    expect(second.unanswered).toBe(false);
  });
});

describe("counterReports", () => {
  it("ranks candidates by damage dealt to the target, minus damage taken", () => {
    const candidates = [usage("Weak", 10), usage("Strong", 10), usage("Useless", 10)].map(estimatedMember);
    // Row = target; incoming = what each candidate deals to it.
    const row = [cell(60, 30, "first"), cell(20, 95, "second"), cell(50, 0, "first")];
    const ranked = counterReports(candidates, row);
    expect(ranked[0].species).toBe("Strong");
    expect(ranked[0].movesFirst).toBe(true);
    expect(ranked.map((r) => r.species)).not.toContain("Useless");
  });
});

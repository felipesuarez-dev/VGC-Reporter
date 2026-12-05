import { describe, expect, it } from "vitest";
import { emptyTeamMember, type PokemonUsage } from "../types";
import type { MatchupCell } from "./matchup";
import { buildMegaStoneIndex } from "./mega";
import { predictRivalBring, transposeMatrix } from "./preview";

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

const usage = (species: string, pct: number, mates: [string, number][] = []) =>
  ({
    species,
    usage_percent: pct,
    top_teammates: mates.map(([name, usage_percent]) => ({ name, usage_percent })),
  }) as unknown as PokemonUsage;

describe("transposeMatrix", () => {
  it("swaps sides: our damage becomes theirs and the turn order flips", () => {
    const [[flipped]] = transposeMatrix([[cell(80, 20, "first")]]);
    expect(flipped.out).toBe(20);
    expect(flipped.incoming).toBe(80);
    expect(flipped.order).toBe("second");
  });
});

describe("predictRivalBring", () => {
  const rival = ["A", "B", "C", "D", "E", "F"].map((s) => ({ member: emptyTeamMember(s), calc: null }));
  // Our single member against the six rivals: every rival trades evenly.
  const matrix = [rival.map(() => cell(50, 50, "tie"))];
  const stones = buildMegaStoneIndex([]);

  it("brings the most used and best-paired species when matchups are even", () => {
    const meta = [
      usage("A", 40, [["B", 60]]),
      usage("B", 35, [["A", 60]]),
      usage("C", 5),
      usage("D", 30, [["A", 30]]),
      usage("E", 2),
      usage("F", 25),
    ];
    const plan = predictRivalBring(rival, matrix, meta, stones);
    expect(plan.picks).toHaveLength(4);
    expect(plan.picks).toEqual(expect.arrayContaining(["A", "B", "D", "F"]));
    expect(plan.leads).toHaveLength(2);
  });

  it("still predicts from matchups when the meta does not know a species", () => {
    const strongE = [rival.map((_, i) => (i === 4 ? cell(10, 100, "second") : cell(50, 50, "tie")))];
    const plan = predictRivalBring(rival, strongE, [], stones);
    expect(plan.picks[0]).toBe("E");
  });
});

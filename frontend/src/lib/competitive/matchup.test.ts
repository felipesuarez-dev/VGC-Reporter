import { describe, expect, it } from "vitest";
import { emptyTeamMember, type TeamMember } from "../types";
import { buildMoveIndex, toCalcPokemon } from "./calc";
import { DEFAULT_FIELD } from "./field";
import { buildMatrix, scoreCandidates, type MatchupCell, type MatchupMember } from "./matchup";
import { buildMegaStoneIndex } from "./mega";
import { selectPlan } from "./plan";

const stones = buildMegaStoneIndex([
  { item: "Garchompite", species: "Garchomp", mega: "Garchomp-Mega" },
  { item: "Charizardite Y", species: "Charizard", mega: "Charizard-Mega-Y" },
]);

function entry(species: string, over: Partial<TeamMember> = {}): MatchupMember {
  const member = { ...emptyTeamMember(species), ...over };
  return { member, calc: toCalcPokemon(member, "champions", new Map()).pokemon };
}

const cell = (out: number, incoming: number, order: MatchupCell["order"] = "tie"): MatchupCell => ({
  out,
  outMove: "x",
  outState: "ok",
  outKo: null,
  incoming,
  incomingMove: "y",
  incomingState: "ok",
  incomingKo: null,
  order,
});

describe("scoreCandidates", () => {
  it("does not take Eviolite or Meganium for a Mega", () => {
    const team = [
      entry("Porygon2", { item: "Eviolite" }),
      entry("Meganium", { item: "Leftovers" }),
      entry("Garchomp", { item: "Garchompite" }),
    ];
    const scored = scoreCandidates(team, [[cell(10, 10)], [cell(10, 10)], [cell(10, 10)]], stones);
    expect(scored.map((c) => c.mega)).toEqual([false, false, true]);
  });

  it("caps overkill so one huge hit cannot outweigh a good matchup spread", () => {
    const team = [entry("Garchomp"), entry("Incineroar")];
    const matrix = [
      [cell(300, 0), cell(0, 0)],
      [cell(90, 0), cell(90, 0)],
    ];
    const [nuke, steady] = scoreCandidates(team, matrix, stones);
    expect(steady.score).toBeGreaterThan(nuke.score);
  });

  it("keeps a single Mega in the four", () => {
    const team = [
      entry("Garchomp", { item: "Garchompite" }),
      entry("Charizard", { item: "Charizardite Y" }),
      entry("Incineroar"),
      entry("Rillaboom"),
      entry("Amoonguss"),
    ];
    const matrix = [[cell(95, 5)], [cell(90, 5)], [cell(40, 20)], [cell(30, 20)], [cell(20, 20)]];
    const plan = selectPlan(scoreCandidates(team, matrix, stones));
    expect(plan.picks).toContain("Garchomp");
    expect(plan.picks).not.toContain("Charizard");
  });
});

describe("buildMatrix", () => {
  const field = DEFAULT_FIELD;
  const index = buildMoveIndex(undefined);

  it("Fake Out moves first even against a faster target", () => {
    const incineroar = entry("Incineroar", {
      ability: "Intimidate",
      nature: "Adamant",
      stat_points: { hp: 32, atk: 32, def: 0, spa: 0, spd: 0, spe: 0 },
      moves: ["Fake Out"],
    });
    const garchomp = entry("Garchomp", {
      ability: "Rough Skin",
      nature: "Jolly",
      stat_points: { hp: 0, atk: 32, def: 0, spa: 0, spd: 0, spe: 32 },
      moves: ["Earthquake"],
    });
    const [[result]] = buildMatrix([incineroar], [garchomp], field, index);
    expect(result.order).toBe("first");
    // Without the priority move, the faster Garchomp acts first.
    const slow = entry("Incineroar", { ...incineroar.member, moves: ["Flare Blitz"] });
    expect(buildMatrix([slow], [garchomp], field, index)[0][0].order).toBe("second");
  });

  it("marks a cell unknown instead of 0% when a species cannot be built", () => {
    const missing: MatchupMember = { member: emptyTeamMember("Missingno"), calc: null };
    const [[result]] = buildMatrix([missing], [entry("Incineroar")], field, index);
    expect(result.outState).toBe("unknown");
    expect(result.out).toBeNull();
  });
});

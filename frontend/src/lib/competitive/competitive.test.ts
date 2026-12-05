import { describe, expect, it } from "vitest";
import { finalStat, natureMultiplier } from "./stats";
import {
  effectiveSpeed,
  maxSpeed,
  minSpeed,
  spNeeded,
  speedOrder,
  turnOrder,
} from "./speed";
import { selectPlan } from "./plan";
import { auditTeam, rolesForMember } from "./audit";
import { analyzeTeamCoverage } from "./coverage";
import { emptyTeamMember, type Pokemon, type TeamMember } from "../types";

describe("finalStat", () => {
  it("uses the Champions level-50 formulas", () => {
    // Sneasler 120 + Jolly 32 = 189
    expect(finalStat("spe", 120, 32, "Jolly")).toBe(189);
    expect(finalStat("spe", 120, 32, null)).toBe(172);
    expect(finalStat("spe", 120, 0, "Brave")).toBe(126);
    expect(finalStat("hp", 100, 32)).toBe(207);
    expect(finalStat("hp", 1, 32)).toBe(1);
  });

  it("applies the nature only to the boosted/dropped stat", () => {
    expect(natureMultiplier("Jolly", "spe")).toBe(1.1);
    expect(natureMultiplier("Jolly", "spa")).toBe(0.9);
    expect(natureMultiplier("Jolly", "atk")).toBe(1);
    expect(natureMultiplier(null, "spe")).toBe(1);
  });
});

describe("effectiveSpeed", () => {
  it("applies item, status, field and stage modifiers", () => {
    expect(effectiveSpeed(100, { choiceScarf: true })).toBe(150);
    expect(effectiveSpeed(100, { paralysis: true })).toBe(50);
    expect(effectiveSpeed(100, { tailwind: true })).toBe(200);
    expect(effectiveSpeed(100, { ironBall: true })).toBe(50);
    expect(effectiveSpeed(100, { stage: 2 })).toBe(200);
    expect(effectiveSpeed(100, { stage: -2 })).toBe(50);
  });

  it("activates weather and terrain abilities only in their field", () => {
    expect(effectiveSpeed(100, { ability: "swift-swim", weather: "rain" })).toBe(200);
    expect(effectiveSpeed(100, { ability: "swift-swim", weather: "sun" })).toBe(100);
    expect(
      effectiveSpeed(100, { ability: "surge-surfer", terrain: "electric" }),
    ).toBe(200);
  });

  it("does not change the stat under Trick Room", () => {
    expect(effectiveSpeed(100, { trickRoom: true })).toBe(100);
  });
});

describe("spNeeded", () => {
  it("returns the exact minimum SP", () => {
    const needed = spNeeded(120, 189, "Jolly");
    expect(needed.possible).toBe(true);
    expect(needed.sp).toBe(32);
    expect(needed.speed).toBe(189);

    const lower = spNeeded(120, 173, "Jolly");
    expect(lower.possible).toBe(true);
    expect(lower.sp).toBe(18);
    expect(lower.speed).toBe(173);
  });

  it("reports an impossible target instead of clamping silently", () => {
    const needed = spNeeded(60, 999, "Timid");
    expect(needed.possible).toBe(false);
    expect(needed.sp).toBe(32);
  });

  it("accounts for modifiers", () => {
    expect(spNeeded(120, 258, "Jolly", { tailwind: true })).toMatchObject({
      sp: 0,
      possible: true,
    });
    expect(spNeeded(120, 280, "Jolly", { choiceScarf: true }).possible).toBe(true);
  });
});

describe("speed order", () => {
  it("ties are 50/50 and Trick Room reverses the order", () => {
    expect(speedOrder(150, 150)).toBe("tie");
    expect(speedOrder(150, 140)).toBe("first");
    expect(speedOrder(150, 140, true)).toBe("second");
    expect(speedOrder(140, 150, true)).toBe("first");
  });

  it("a higher-priority move goes first regardless of Speed or Trick Room", () => {
    expect(turnOrder({ speed: 50, priority: 3 }, { speed: 200, priority: 0 })).toBe("first");
    expect(turnOrder({ speed: 200, priority: 0 }, { speed: 50, priority: 1 })).toBe("second");
    expect(turnOrder({ speed: 50, priority: 3 }, { speed: 200, priority: 0 }, true)).toBe("first");
  });

  it("same priority falls back to Speed and Trick Room", () => {
    expect(turnOrder({ speed: 150, priority: 0 }, { speed: 140, priority: 0 })).toBe("first");
    expect(turnOrder({ speed: 150, priority: 0 }, { speed: 140, priority: 0 }, true)).toBe("second");
    expect(turnOrder({ speed: 90, priority: 1 }, { speed: 100, priority: 1 })).toBe("second");
  });

  it("max and min helpers bracket the legal range", () => {
    expect(maxSpeed(120)).toBe(189);
    expect(minSpeed(120)).toBe(126);
  });
});

describe("selectPlan", () => {
  it("brings four, leads with the two best and keeps the rest as reserves", () => {
    const plan = selectPlan([
      { id: "a", score: 10 },
      { id: "b", score: 9 },
      { id: "c", score: 8 },
      { id: "d", score: 7 },
      { id: "e", score: 6 },
    ]);
    expect(plan.picks).toEqual(["a", "b", "c", "d"]);
    expect(plan.leads).toEqual(["a", "b"]);
    expect(plan.reserves).toEqual(["e"]);
  });

  it("never brings two Megas, even if the second scores higher", () => {
    const plan = selectPlan([
      { id: "mega-a", score: 10, mega: true },
      { id: "mega-b", score: 9, mega: true },
      { id: "c", score: 8 },
      { id: "d", score: 7 },
      { id: "e", score: 6 },
    ]);
    expect(plan.picks).toEqual(["mega-a", "c", "d", "e"]);
    expect(plan.reserves[0]).toBe("mega-b");
  });
});

function member(species: string, over: Partial<TeamMember> = {}): TeamMember {
  return { ...emptyTeamMember(species), ...over };
}

function mon(name: string, types: Pokemon["types"]): Pokemon {
  return {
    id: name.toLowerCase(),
    name,
    num: 1,
    types,
    base_stats: { hp: 80, atk: 80, def: 80, spa: 80, spd: 80, spe: 80 },
    abilities: ["Intimidate"],
    sprite_url: "",
    sprite_fallback_url: null,
    home_sprite_url: null,
  };
}

describe("auditTeam", () => {
  it("detects the roles a team is missing", () => {
    const audit = auditTeam([
      member("Incineroar", {
        ability: "Intimidate",
        moves: ["Fake Out", "Flare Blitz", "Knock Off", "Parting Shot"],
      }),
      member("Rillaboom", {
        moves: ["Grassy Glide", "Wood Hammer", "U-turn", "Protect"],
      }),
    ]);
    const present = audit.roles.filter((r) => r.members.length > 0).map((r) => r.role);
    expect(present).toContain("fake_out");
    expect(present).toContain("intimidate");
    expect(present).toContain("priority");
    expect(present).toContain("protect");
    expect(audit.missing).toContain("speed_control");
    expect(audit.missing).toContain("trick_room");
  });

  it("does not count a move twice for one role", () => {
    const roles = rolesForMember(
      member("Pelipper", { moves: ["Tailwind", "Hurricane", "Protect", "Wide Guard"] }),
    );
    expect(roles.filter((r) => r === "speed_control")).toHaveLength(1);
  });
});

describe("analyzeTeamCoverage", () => {
  const pokedex: Pokemon[] = [
    mon("Charizard", ["Fire", "Flying"]),
    mon("Rillaboom", ["Grass"]),
    mon("Incineroar", ["Fire", "Dark"]),
  ];

  it("counts shared weaknesses and offensive gaps", () => {
    const coverage = analyzeTeamCoverage(
      [member("Charizard"), member("Incineroar"), member("Rillaboom")],
      pokedex,
    );
    // Charizard is 4× weak to Rock, Incineroar 2×; Rillaboom resists it.
    expect(coverage.weak.Rock).toBe(2);
    expect(coverage.sharedWeaknesses).not.toContain("Rock");
    expect(coverage.offensiveGaps).toContain("Fairy");
    expect(coverage.unprotected).toContain("Rock");
  });
});

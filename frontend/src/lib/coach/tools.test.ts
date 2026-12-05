import { describe, expect, it, vi } from "vitest";
import { emptyTeam, type PokemonUsage, type Team } from "../types";
import { parseMember, runCoachTool, type CoachToolDeps } from "./tools";

const entry = (name: string, usage_percent = 50) => ({ name, usage_percent, count: 1 });

function usage(species: string, pct: number, moves: string[], nature = "Adamant"): PokemonUsage {
  return {
    species,
    usage_percent: pct,
    count: 10,
    top_items: [entry("Sitrus Berry")],
    top_moves: moves.map((move) => entry(move)),
    top_abilities: [],
    top_tera: [],
    top_teammates: [],
    top_natures: [entry(nature)],
    common_movesets: [],
  } as unknown as PokemonUsage;
}

const META = [
  usage("Incineroar", 45, ["Flare Blitz", "Fake Out", "Knock Off", "Parting Shot"]),
  usage("Rillaboom", 35, ["Grassy Glide", "Wood Hammer", "Fake Out", "U-turn"]),
  usage("Garchomp", 30, ["Earthquake", "Dragon Claw", "Rock Slide", "Protect"], "Jolly"),
  usage("Pelipper", 20, ["Hurricane", "Weather Ball", "Wide Guard", "Tailwind"], "Modest"),
];

function deps(): CoachToolDeps & { saved: Team[] } {
  let draft = emptyTeam("regulation-m-d" as Team["format"]);
  const saved: Team[] = [];
  return {
    saved,
    pokedex: async () => [],
    translations: async () => undefined,
    megaStones: async () => [],
    meta: async () => META,
    activeFormat: () => "regulation-m-d",
    draft: {
      get: () => draft,
      set: (team) => {
        draft = team;
        saved.push(team);
      },
    },
    validateTeam: vi.fn(async () => []),
  };
}

const call = (name: string, args: unknown, d = deps()) => runCoachTool(name, JSON.stringify(args), d);

describe("runCoachTool", () => {
  it("never throws: bad JSON and unknown tools become errors", async () => {
    expect(await runCoachTool("damage_calc", "{oops", deps())).toEqual({ error: "arguments are not valid JSON" });
    expect(await call("nope", {})).toEqual({ error: "tool nope is not available" });
  });

  it("damage_calc returns real rolls and the KO class", async () => {
    const result = (await call("damage_calc", {
      attacker: { species: "Garchomp", nature: "Jolly", stat_points: { atk: 32 } },
      defender: { species: "Incineroar" },
      move: "Earthquake",
    })) as Record<string, unknown>;
    expect(result.state).toBe("ok");
    expect(result.max_pct as number).toBeGreaterThan(result.min_pct as number);
    expect(["guaranteed", "possible", "none"]).toContain(result.ko);
  });

  it("matchup returns a plan and one cell per pairing", async () => {
    const team = { members: META.slice(0, 2).map((m) => ({ species: m.species, moves: m.top_moves.map((x) => x.name) })) };
    const rival = { members: META.slice(2).map((m) => ({ species: m.species, moves: m.top_moves.map((x) => x.name) })) };
    const result = (await call("matchup", { our_team: team, rival_team: rival })) as {
      plan: { picks: string[] };
      matrix: unknown[];
    };
    expect(result.matrix).toHaveLength(4);
    expect(result.plan.picks.length).toBeGreaterThan(0);
  });

  it("threats ranks the meta against a team", async () => {
    const result = (await call("threats", {
      team: { members: [{ species: "Pelipper", moves: ["Hurricane", "Weather Ball"] }] },
      top: 3,
    })) as { threats: { species: string }[]; format: string };
    expect(result.format).toBe("regulation-m-d");
    expect(result.threats).toHaveLength(3);
  });

  it("counters never lists the target itself", async () => {
    const result = (await call("counters", { species: "Incineroar", top: 3 })) as {
      counters: { species: string }[];
    };
    expect(result.counters.map((c) => c.species)).not.toContain("Incineroar");
  });

  it("update_team writes the draft and validates it", async () => {
    const d = deps();
    const result = (await call(
      "update_team",
      { team: { name: "Sol", members: [{ species: "Torkoal", moves: ["Eruption"] }] } },
      d,
    )) as { applied: boolean; members: number };
    expect(result.applied).toBe(true);
    expect(result.members).toBe(1);
    expect(d.saved[0].name).toBe("Sol");
    expect(d.validateTeam).toHaveBeenCalled();
  });
});

describe("parseMember", () => {
  it("drops unknown fields and keeps at most four moves", () => {
    const member = parseMember({ species: "Kingambit", moves: ["a", "b", "c", "d", "e", 3], hack: true });
    expect(member.moves).toEqual(["a", "b", "c", "d"]);
    expect(member.level).toBe(50);
    expect("hack" in member).toBe(false);
  });
});

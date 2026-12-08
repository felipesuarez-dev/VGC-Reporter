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
    activeFormat: async () => "regulation-m-d",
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

  it("update_team builds for the regulation in force, not the draft's old one", async () => {
    // 0.9.2: the draft was M-C, so an M-D team got Heatran flagged and the
    // Coach swapped Pokémon away from the plan.
    const d = deps();
    d.draft.set(emptyTeam("regulation-m-c" as Team["format"]));
    const result = (await call("update_team", { team: { members: [{ species: "Heatran" }] } }, d)) as {
      regulation: string;
    };
    expect(result.regulation).toBe("regulation-m-d");
    expect(d.draft.get().format).toBe("regulation-m-d");
  });

  it("update_team makes a new team with the model's name instead of reusing the loaded one", async () => {
    const d = deps();
    d.draft.set({
      ...emptyTeam("regulation-m-c" as Team["format"]),
      id: 2,
      name: "Copia de Equipo IA - ChatGPT",
      members: [{ ...emptyTeam().members[0], species: "Salamence" }, ...emptyTeam().members.slice(1)],
    });
    await call("update_team", { team: { name: "Grassy Tailwind", members: [{ species: "Rillaboom" }] } }, d);
    expect(d.draft.get().id).toBeNull();
    expect(d.draft.get().name).toBe("Grassy Tailwind");
    await call("update_team", { team: { members: [{ species: "Rillaboom", item: "Miracle Seed" }] } }, d);
    expect(d.draft.get().name).toBe("Grassy Tailwind");
  });

  it("update_team names an unnamed new team", async () => {
    const d = deps();
    await call("update_team", { team: { members: [{ species: "Rillaboom" }] } }, d);
    expect(d.draft.get().name).toMatch(/^Coach M-D /);
  });

  it("team_sheet writes the team with official names in the app language", async () => {
    const d = deps();
    d.language = () => "es";
    d.label = (kind, value) => (kind === "nature" && value === "Adamant" ? "Firme" : value);
    d.translations = async () => ({
      moves: { grassyglide: { en: "Grassy Glide", es: "Fitoimpulso", fr: "", it: "", pt: "", es419: "" } },
      abilities: { grassysurge: { en: "Grassy Surge", es: "Herbogénesis", fr: "", it: "", pt: "", es419: "" } },
      items: {},
    });
    const sheet = (await call(
      "team_sheet",
      { team: { members: [{ species: "Rillaboom", ability: "Grassy Surge", nature: "Adamant", moves: ["Grassy Glide"] }] } },
      d,
    )) as { language: string; members: { ability: string; nature: string; moves: string[] }[] };
    expect(sheet.language).toBe("es");
    expect(sheet.members[0]).toMatchObject({ ability: "Herbogénesis", nature: "Firme", moves: ["Fitoimpulso"] });
  });

  it("update_team stores the game plan the Coach writes", async () => {
    const d = deps();
    await call("update_team", { team: { notes: "## Leads\n- Rillaboom + Whimsicott", members: [{ species: "Rillaboom" }] } }, d);
    expect(d.draft.get().notes).toContain("## Leads");
  });

  it("update_team writes the game plan as Markdown with official names in the app language", async () => {
    const d = deps();
    d.language = () => "es";
    d.text = (key) => ({ heading: "Plan de partida", leads: "Leads", col_lead: "Lead", col_when: "Cuándo", col_why: "Por qué" })[key as string] ?? key;
    d.translations = async () => ({
      moves: { tailwind: { en: "Tailwind", es: "Viento Afín", fr: "", it: "", pt: "", es419: "" } },
      abilities: {},
      items: {},
    });
    const result = (await call(
      "update_team",
      {
        team: {
          name: "Grassy",
          members: [{ species: "Whimsicott", moves: ["Tailwind"] }],
          game_plan: { leads: [{ lead: ["Rillaboom", "Whimsicott"], when: "Por defecto", why: "Tailwind en el turno 1 para que los demás ataquen primero" }] },
        },
      },
      d,
    )) as { game_plan_issue?: string };
    expect(result.game_plan_issue).toBeUndefined();
    const notes = d.draft.get().notes ?? "";
    expect(notes).toContain("## Plan de partida: Grassy");
    expect(notes).toContain("| **Whimsicott** |");
    expect(notes).toContain("Viento Afín en el turno 1");
  });

  it("update_team refuses a game plan written in English when the app is in Spanish", async () => {
    const d = deps();
    d.language = () => "es";
    const result = (await call(
      "update_team",
      {
        team: {
          members: [{ species: "Rillaboom" }],
          notes: "Lead Rillaboom with Whimsicott and set Tailwind on turn one, then attack with the rest of the team before the opponent.",
        },
      },
      d,
    )) as { game_plan_issue?: string };
    expect(result.game_plan_issue).toMatch(/Spanish/);
    expect(d.draft.get().notes).not.toContain("Tailwind on turn one");
  });

  it("update_team mirrors stat points into EVs so they count as assigned", async () => {
    const d = deps();
    await call(
      "update_team",
      { team: { members: [{ species: "Rillaboom", stat_points: { hp: 28, atk: 32, spd: 6 } }] } },
      d,
    );
    const member = d.draft.get().members[0];
    expect(member.stat_points.atk).toBe(32);
    expect(Object.values(member.evs).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  it("update_team flags a resend that fails the same way", async () => {
    const d = deps();
    d.validateTeam = vi.fn(async () => [{ kind: "item_clause", item: "Focus Sash" }] as never);
    const team = { team: { members: [{ species: "Whimsicott", item: "Focus Sash" }] } };
    const first = (await call("update_team", team, d)) as { note?: string };
    const second = (await call("update_team", team, d)) as { note?: string };
    expect(first.note).toBeUndefined();
    expect(second.note).toMatch(/Same violations/);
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

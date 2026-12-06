import { Field } from "@smogon/calc";
import { evsToStatPoints } from "../champions";
import { auditTeam } from "../competitive/audit";
import {
  bestDamage,
  buildMoveIndex,
  buildPokedexIndex,
  toCalcPokemon,
} from "../competitive/calc";
import { DEFAULT_FIELD } from "../competitive/field";
import { buildMatrix, scoreCandidates, type MatchupMember } from "../competitive/matchup";
import { buildMegaStoneIndex } from "../competitive/mega";
import { selectPlan } from "../competitive/plan";
import { finalStat } from "../competitive/stats";
import { resolveSpecies } from "../speciesLookup";
import { buildThreatTeam, counterReports, estimatedMember, threatReports } from "../competitive/threats";
import {
  canonicalSpeciesId,
  emptyTeamMember,
  type MegaStone,
  type Pokemon,
  type PokemonUsage,
  type Team,
  type TeamMember,
  type TranslationTable,
} from "../types";

/** What the tools read from the app. Injected so every tool is testable. */
export interface CoachToolDeps {
  pokedex: () => Promise<Pokemon[]>;
  translations: () => Promise<TranslationTable | undefined>;
  megaStones: () => Promise<MegaStone[]>;
  meta: (format: string) => Promise<PokemonUsage[]>;
  activeFormat: () => string;
  draft: { get: () => Team; set: (team: Team) => void };
  validateTeam: (team: Team) => Promise<unknown>;
}

type Args = Record<string, unknown>;

const DEFAULT_THREATS = 12;

/** A team member from the loose JSON a model sends. Unknown fields drop. */
export function parseMember(raw: unknown): TeamMember {
  if (!raw || typeof raw !== "object") return emptyTeamMember();
  const member = raw as Record<string, unknown>;
  const base = emptyTeamMember(typeof member.species === "string" ? member.species : "");
  const evs =
    member.evs && typeof member.evs === "object"
      ? { ...base.evs, ...(member.evs as TeamMember["evs"]) }
      : base.evs;
  const statPoints =
    member.stat_points && typeof member.stat_points === "object"
      ? { ...base.stat_points, ...(member.stat_points as TeamMember["stat_points"]) }
      : evsToStatPoints(evs);
  return {
    ...base,
    item: typeof member.item === "string" ? member.item : null,
    ability: typeof member.ability === "string" ? member.ability : null,
    nature: typeof member.nature === "string" ? (member.nature as TeamMember["nature"]) : null,
    moves: Array.isArray(member.moves)
      ? member.moves.filter((move): move is string => typeof move === "string").slice(0, 4)
      : [],
    evs,
    stat_points: statPoints,
    level: 50,
  };
}

function parseMembers(raw: unknown): TeamMember[] {
  const team = raw && typeof raw === "object" ? (raw as Args) : {};
  const list = Array.isArray(team.members) ? team.members : Array.isArray(raw) ? raw : [];
  return list.map(parseMember).filter((member) => member.species.trim());
}

async function calcContext(deps: CoachToolDeps) {
  const [pokedex, translations, stones] = await Promise.all([
    deps.pokedex(),
    deps.translations(),
    deps.megaStones().catch(() => [] as MegaStone[]),
  ]);
  return {
    pokedexIndex: buildPokedexIndex(pokedex),
    moveIndex: buildMoveIndex(translations),
    megaIndex: buildMegaStoneIndex(stones),
    pokedex,
  };
}

type Ctx = Awaited<ReturnType<typeof calcContext>>;

function toMatchup(members: TeamMember[], ctx: Ctx): MatchupMember[] {
  return members.map((member) => ({
    member,
    calc: toCalcPokemon(member, "champions", ctx.pokedexIndex).pokemon,
  }));
}

const round = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);

function formatOf(args: Args, deps: CoachToolDeps): string {
  return typeof args.format === "string" && args.format.startsWith("regulation-")
    ? args.format
    : deps.activeFormat();
}

function topOf(args: Args): number {
  const n = typeof args.top === "number" ? Math.round(args.top) : DEFAULT_THREATS;
  return Math.min(24, Math.max(3, n));
}

async function updateTeam(args: Args, deps: CoachToolDeps) {
  const raw = (args.team && typeof args.team === "object" ? args.team : args) as Args;
  const current = deps.draft.get();
  const rawMembers = Array.isArray(raw.members) ? raw.members : [];
  const pokedex = await deps.pokedex();
  const members = Array.from({ length: 6 }, (_, index) => {
    if (!rawMembers[index] || typeof rawMembers[index] !== "object") {
      return current.members[index] ?? emptyTeamMember();
    }
    const member = parseMember(rawMembers[index]);
    // Store the Pokédex spelling ("Heatran-Mega", not "Mega Heatran") so the
    // builder finds its sprite, stats and Mega preview.
    const known = resolveSpecies(member.species, pokedex);
    return known ? { ...member, species: known.name } : member;
  });
  const format =
    typeof raw.format === "string" && raw.format.startsWith("regulation-")
      ? (raw.format as Team["format"])
      : current.format;
  const next: Team = {
    ...current,
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : current.name,
    format,
    build_mode: "champions",
    members,
  };
  deps.draft.set(next);
  const violations = await deps.validateTeam(next).catch(() => []);
  return {
    ok: true,
    applied: true,
    name: next.name,
    members: members.filter((member) => member.species).length,
    violations,
  };
}

async function speedTiers(args: Args, deps: CoachToolDeps) {
  const species = Array.isArray(args.species) ? (args.species as unknown[]) : [];
  const pokedex = await deps.pokedex();
  return {
    tiers: species
      .filter((name): name is string => typeof name === "string")
      .map((name) => {
        const mon = pokedex.find(
          (candidate) => candidate.id === canonicalSpeciesId(name) || candidate.name === name,
        );
        return mon
          ? {
              species: mon.name,
              base: mon.base_stats.spe,
              max: finalStat("spe", mon.base_stats.spe, 32, "Timid"),
              neutral_max: finalStat("spe", mon.base_stats.spe, 32, "Hardy"),
              min: finalStat("spe", mon.base_stats.spe, 0, "Brave"),
            }
          : { species: name, error: "not found" };
      }),
  };
}

async function damageCalc(args: Args, deps: CoachToolDeps) {
  const attacker = parseMember(args.attacker);
  const defender = parseMember(args.defender);
  const move = typeof args.move === "string" ? args.move : attacker.moves[0];
  if (!attacker.species || !defender.species || !move) {
    return { error: "attacker.species, defender.species and move are required" };
  }
  const ctx = await calcContext(deps);
  const [ours, theirs] = toMatchup([attacker, defender], ctx);
  if (!ours.calc || !theirs.calc) return { error: "unknown species" };
  const result = bestDamage(ours.calc, theirs.calc, [move], new Field(), ctx.moveIndex);
  return {
    attacker: attacker.species,
    defender: defender.species,
    move: result.move ?? move,
    state: result.state,
    min_pct: round(result.minPct),
    max_pct: round(result.pct),
    ko: result.koClass,
    priority: result.priority,
  };
}

async function matchup(args: Args, deps: CoachToolDeps) {
  const ours = parseMembers(args.our_team);
  const rival = parseMembers(args.rival_team);
  if (ours.length === 0 || rival.length === 0) {
    return { error: "our_team.members and rival_team.members are required" };
  }
  const ctx = await calcContext(deps);
  const mine = toMatchup(ours, ctx);
  const matrix = buildMatrix(mine, toMatchup(rival, ctx), DEFAULT_FIELD, ctx.moveIndex);
  const plan = selectPlan(scoreCandidates(mine, matrix, ctx.megaIndex));
  return {
    plan,
    matrix: ours.flatMap((member, row) =>
      rival.map((enemy, col) => {
        const cell = matrix[row][col];
        return {
          ours: member.species,
          theirs: enemy.species,
          dealt_pct: round(cell.out),
          dealt_move: cell.outMove,
          dealt_ko: cell.outKo,
          taken_pct: round(cell.incoming),
          taken_move: cell.incomingMove,
          taken_ko: cell.incomingKo,
          order: cell.order,
        };
      }),
    ),
  };
}

async function threats(args: Args, deps: CoachToolDeps) {
  const ours = parseMembers(args.team);
  if (ours.length === 0) return { error: "team.members is required" };
  const format = formatOf(args, deps);
  const [meta, ctx] = await Promise.all([deps.meta(format), calcContext(deps)]);
  const threatTeam = buildThreatTeam(meta, topOf(args));
  const matrix = buildMatrix(
    toMatchup(ours, ctx),
    toMatchup(threatTeam, ctx),
    DEFAULT_FIELD,
    ctx.moveIndex,
  );
  return {
    format,
    note: "Threat sets are the most common build in the merged meta data, with an estimated SP spread.",
    threats: threatReports(threatTeam, matrix),
  };
}

async function counters(args: Args, deps: CoachToolDeps) {
  const species = typeof args.species === "string" ? args.species.trim() : "";
  if (!species) return { error: "species is required" };
  const format = formatOf(args, deps);
  const [meta, ctx] = await Promise.all([deps.meta(format), calcContext(deps)]);
  const known = meta.find((entry) => canonicalSpeciesId(entry.species) === canonicalSpeciesId(species));
  const target = args.set ? parseMember({ ...(args.set as Args), species }) : known ? estimatedMember(known) : emptyTeamMember(species);
  const candidates = buildThreatTeam(meta, topOf(args), new Set([target.species]));
  const [row] = buildMatrix(
    toMatchup([target], ctx),
    toMatchup(candidates, ctx),
    DEFAULT_FIELD,
    ctx.moveIndex,
  );
  return {
    format,
    target: { species: target.species, moves: target.moves, item: target.item },
    note: "Damage uses the most common meta sets; dealt = damage to the target.",
    counters: counterReports(candidates, row ?? []),
  };
}

const TOOLS: Record<string, (args: Args, deps: CoachToolDeps) => Promise<unknown>> = {
  update_team: updateTeam,
  speed_tiers: speedTiers,
  audit_team: async (args) => auditTeam(parseMembers(args.team)),
  damage_calc: damageCalc,
  matchup,
  threats,
  counters,
};

export function isFrontendTool(name: string): boolean {
  return name in TOOLS;
}

/** Runs a tool the backend delegated to the webview. Never throws. */
export async function runCoachTool(name: string, rawArgs: string, deps: CoachToolDeps): Promise<unknown> {
  let args: Args = {};
  try {
    args = JSON.parse(rawArgs || "{}") as Args;
  } catch {
    return { error: "arguments are not valid JSON" };
  }
  const tool = TOOLS[name];
  if (!tool) return { error: `tool ${name} is not available` };
  try {
    return await tool(args, deps);
  } catch (error) {
    return { error: (error as Error).message };
  }
}

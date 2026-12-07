import { Field } from "@smogon/calc";
import { evsToStatPoints, statPointsToEvs } from "../champions";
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
import {
  localizePlan,
  nameLocalizer,
  parseGamePlan,
  planProse,
  renderGamePlan,
  wrongLanguage,
  type GamePlanKey,
} from "./gamePlan";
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
  /** The regulation in force (not the one Novedades may be pinned to). */
  activeFormat: () => Promise<string>;
  draft: { get: () => Team; set: (team: Team) => void };
  validateTeam: (team: Team) => Promise<unknown>;
  /** App language (es, en, fr, it, pt): the sheet is written in it. */
  language?: () => string;
  /** Localized nature/type label from the app's own i18n tables. */
  label?: (kind: "nature" | "type", value: string) => string;
  /** Game plan headings in the app language. */
  text?: (key: GamePlanKey) => string;
}

const LANGUAGE_NAMES: Record<string, string> = {
  es: "Spanish",
  pt: "Portuguese",
  it: "Italian",
  fr: "French",
  en: "English",
};

type Lang = "en" | "es" | "fr" | "it" | "pt";
const LANGS: readonly Lang[] = ["en", "es", "fr", "it", "pt"];

function langOf(deps: CoachToolDeps): Lang {
  const head = (deps.language?.() ?? "en").slice(0, 2).toLowerCase();
  return (LANGS as readonly string[]).includes(head) ? (head as Lang) : "en";
}

/**
 * The team written in the app's language with the official names from our
 * translation table. Models translating on their own got names wrong
 * (Grassy Glide as "Golpe Hierba" instead of "Fitoimpulso"), so the answer
 * must copy these.
 */
async function teamSheet(members: TeamMember[], deps: CoachToolDeps) {
  const lang = langOf(deps);
  const [table, pokedex] = await Promise.all([deps.translations(), deps.pokedex()]);
  const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const local = (kind: "moves" | "abilities" | "items", name: string | null | undefined) => {
    if (!name) return null;
    const entry = table?.[kind][key(name)];
    return entry?.[lang] || entry?.en || name;
  };
  const label = (kind: "nature" | "type", value: string) => deps.label?.(kind, value) ?? value;
  return {
    language: lang,
    members: members
      .filter((member) => member.species.trim())
      .map((member) => {
        const mon = resolveSpecies(member.species, pokedex);
        return {
          species: member.species,
          types: (mon?.types ?? []).map((type) => label("type", type)),
          item: local("items", member.item),
          ability: local("abilities", member.ability),
          nature: member.nature ? label("nature", member.nature) : null,
          moves: member.moves.filter(Boolean).map((move) => local("moves", move)),
          stat_points: member.stat_points,
          english: { item: member.item, ability: member.ability, nature: member.nature, moves: member.moves.filter(Boolean) },
        };
      }),
  };
}

type Args = Record<string, unknown>;

const DEFAULT_THREATS = 12;
/** Violations of the last update_team call, to spot a model resending the same team. */
let lastViolations = "";

/** A team member from the loose JSON a model sends. Unknown fields drop. */
export function parseMember(raw: unknown): TeamMember {
  if (!raw || typeof raw !== "object") return emptyTeamMember();
  const member = raw as Record<string, unknown>;
  const base = emptyTeamMember(typeof member.species === "string" ? member.species : "");
  const evs =
    member.evs && typeof member.evs === "object"
      ? { ...base.evs, ...(member.evs as TeamMember["evs"]) }
      : base.evs;
  const givenPoints =
    member.stat_points && typeof member.stat_points === "object"
      ? { ...base.stat_points, ...(member.stat_points as TeamMember["stat_points"]) }
      : null;
  const statPoints = givenPoints ?? evsToStatPoints(evs);
  // Champions builds send stat points; the EVs mirror them. Left at zero,
  // validation flagged every slot "evs_not_assigned" and the Coach looped.
  const mirroredEvs =
    givenPoints && Object.values(evs).every((value) => value === 0)
      ? statPointsToEvs(givenPoints)
      : evs;
  return {
    ...base,
    item: typeof member.item === "string" ? member.item : null,
    ability: typeof member.ability === "string" ? member.ability : null,
    nature: typeof member.nature === "string" ? (member.nature as TeamMember["nature"]) : null,
    moves: Array.isArray(member.moves)
      ? member.moves.filter((move): move is string => typeof move === "string").slice(0, 4)
      : [],
    evs: mirroredEvs,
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

async function formatOf(args: Args, deps: CoachToolDeps): Promise<string> {
  return typeof args.format === "string" && args.format.startsWith("regulation-")
    ? args.format
    : deps.activeFormat();
}

function topOf(args: Args): number {
  const n = typeof args.top === "number" ? Math.round(args.top) : DEFAULT_THREATS;
  return Math.min(24, Math.max(3, n));
}

function sameSpecies(a: TeamMember[], b: TeamMember[]): boolean {
  const key = (members: TeamMember[]) =>
    members.map((member) => member.species.toLowerCase()).filter(Boolean).sort().join("|");
  return key(a) !== "" && key(a) === key(b);
}

/** Fallback name when the model sends none: "Coach M-D 06/12". */
function coachTeamName(format: string): string {
  const code = format.replace(/^regulation-/, "").toUpperCase();
  const date = new Date().toLocaleDateString(undefined, { day: "2-digit", month: "2-digit" });
  return `Coach ${code} ${date}`;
}

/**
 * The builder's "Plan de partida": the app writes the Markdown (headings, team
 * table, sections) from the model's `game_plan`, swaps English names for the
 * official ones and refuses prose in another language. 0.9.5 stored the
 * model's English paragraph as it came.
 */
async function gamePlanNotes(
  raw: Args,
  name: string,
  sheet: Awaited<ReturnType<typeof teamSheet>>,
  deps: CoachToolDeps,
  previous: string | null,
): Promise<{ notes: string | null; issue?: string }> {
  const plan = parseGamePlan(raw.game_plan);
  const free = typeof raw.notes === "string" ? raw.notes.trim() : "";
  const render = (body: Parameters<typeof renderGamePlan>[0]["plan"], notes = "") =>
    renderGamePlan({ name, members: sheet.members, plan: body, notes, text: deps.text });
  const language = LANGUAGE_NAMES[sheet.language] ?? sheet.language;
  if (!plan && !free) {
    if (previous) return { notes: previous };
    return {
      notes: render(null),
      issue: `game_plan is missing. Call update_team again with the same members and a game_plan (summary, roles, leads, matchups, tips) written in ${language}.`,
    };
  }
  const natures = sheet.members.flatMap((member) =>
    member.english.nature && member.nature ? [[member.english.nature, member.nature] as [string, string]] : [],
  );
  const localize = nameLocalizer(await deps.translations(), sheet.language, natures);
  if (wrongLanguage(localize(planProse(plan, free)), sheet.language)) {
    return {
      notes: render(null),
      issue: `The game plan is not written in ${language}, the app language, so it was not saved. Rewrite every text of game_plan in ${language} and call update_team again with the same members.`,
    };
  }
  return { notes: render(plan && localizePlan(plan, localize), localize(free)) };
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
  // Build for the regulation in force unless the model names one: keeping the
  // draft's old format validated an M-D team against M-C and flagged Heatran.
  const format = (
    typeof raw.format === "string" && raw.format.startsWith("regulation-")
      ? raw.format
      : await deps.activeFormat()
  ) as Team["format"];
  // A team with other species is a new team: keeping the loaded team's id and
  // name showed it as "Copia de …" and saving overwrote that saved team.
  const sameTeam = sameSpecies(current.members, members);
  const given = typeof raw.name === "string" ? raw.name.trim() : "";
  const name = given || (sameTeam && current.name ? current.name : coachTeamName(format));
  const sheet = await teamSheet(members, deps);
  const { notes, issue } = await gamePlanNotes(raw, name, sheet, deps, sameTeam ? current.notes : null);
  const next: Team = {
    ...current,
    id: sameTeam ? current.id : null,
    name,
    notes,
    format,
    build_mode: "champions",
    members,
    created_at: sameTeam ? current.created_at : null,
    updated_at: sameTeam ? current.updated_at : null,
  };
  deps.draft.set(next);
  const violations = await deps.validateTeam(next).catch(() => []);
  const signature = JSON.stringify(violations);
  const repeated = signature !== "[]" && signature === lastViolations;
  lastViolations = signature;
  return {
    ok: true,
    applied: true,
    regulation: format,
    name: next.name,
    members: members.filter((member) => member.species).length,
    violations,
    sheet,
    ...(issue && { game_plan_issue: issue }),
    ...(repeated && {
      note: "Same violations as the previous call. Do not resend the same team: change what the violations point at, or stop and explain to the user what is blocking.",
    }),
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
  const format = await formatOf(args, deps);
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
  const format = await formatOf(args, deps);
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
  team_sheet: async (args, deps) => teamSheet(parseMembers(args.team), deps),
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

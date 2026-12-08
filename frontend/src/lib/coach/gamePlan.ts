import type { StatPointSpread, TranslationTable } from "../types";
import { localName } from "../locale";

/**
 * The game plan the Coach leaves in the builder. The model sends sections and
 * the app writes the Markdown: in 0.9.5 the model saved one English paragraph
 * with no format while the app was in Spanish.
 */
export interface GamePlanInput {
  summary?: string;
  roles: { species: string; role: string }[];
  leads: { lead: string; when: string; why: string }[];
  matchups: { threat: string; answer: string }[];
  tips: string[];
}

/** A team member as `team_sheet` writes it: names already in the app language. */
export interface SheetMember {
  species: string;
  item: string | null;
  ability: string | null;
  nature: string | null;
  moves: (string | null)[];
  stat_points: StatPointSpread;
}

export type GamePlanKey =
  | "heading"
  | "summary"
  | "team"
  | "roles"
  | "leads"
  | "matchups"
  | "tips"
  | "col_pokemon"
  | "col_item"
  | "col_ability"
  | "col_nature"
  | "col_moves"
  | "col_sp"
  | "col_lead"
  | "col_when"
  | "col_why"
  | "col_threat"
  | "col_answer";

const ENGLISH: Record<GamePlanKey, string> = {
  heading: "Game plan",
  summary: "Summary",
  team: "Team",
  roles: "Role of each Pokémon",
  leads: "Leads",
  matchups: "Key matchups",
  tips: "Reminders",
  col_pokemon: "Pokémon",
  col_item: "Item",
  col_ability: "Ability",
  col_nature: "Nature",
  col_moves: "Moves",
  col_sp: "SP (HP/Atk/Def/SpA/SpD/Spe)",
  col_lead: "Lead",
  col_when: "When",
  col_why: "Why",
  col_threat: "Threat",
  col_answer: "How to play it",
};

export const englishPlanText = (key: GamePlanKey) => ENGLISH[key];

const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const list = (value: unknown) => (Array.isArray(value) ? value : []);
const obj = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

/** The `game_plan` object from loose model JSON; null when it carries nothing. */
export function parseGamePlan(raw: unknown): GamePlanInput | null {
  if (!raw || typeof raw !== "object") return null;
  const plan = raw as Record<string, unknown>;
  const leadName = (value: unknown) =>
    Array.isArray(value) ? value.map(str).filter(Boolean).join(" + ") : str(value);
  const parsed: GamePlanInput = {
    summary: str(plan.summary) || undefined,
    roles: list(plan.roles)
      .map(obj)
      .map((role) => ({ species: str(role.species), role: str(role.role) }))
      .filter((role) => role.species && role.role),
    leads: list(plan.leads)
      .map(obj)
      .map((lead) => ({ lead: leadName(lead.lead ?? lead.pokemon), when: str(lead.when), why: str(lead.why) }))
      .filter((lead) => lead.lead),
    matchups: list(plan.matchups)
      .map(obj)
      .map((row) => ({ threat: str(row.threat), answer: str(row.answer) }))
      .filter((row) => row.threat && row.answer),
    tips: list(plan.tips).map(str).filter(Boolean),
  };
  const empty =
    !parsed.summary && !parsed.roles.length && !parsed.leads.length && !parsed.matchups.length && !parsed.tips.length;
  return empty ? null : parsed;
}

/** Every text the model wrote, to check its language. */
export function planProse(plan: GamePlanInput | null, notes: string): string {
  if (!plan) return notes;
  return [
    plan.summary ?? "",
    ...plan.roles.map((row) => row.role),
    ...plan.leads.flatMap((row) => [row.when, row.why]),
    ...plan.matchups.map((row) => row.answer),
    ...plan.tips,
    notes,
  ].join("\n");
}

type Lang = "en" | "es" | "fr" | "it" | "pt";

const ENGLISH_WORDS = new Set(
  "the with and under into when against before after is are this that for of to its their then from on by while if".split(" "),
);
const OWN_WORDS: Record<Exclude<Lang, "en">, Set<string>> = {
  es: new Set("el la los las con y de del para contra cuando que en su sus es un una por al se lo si".split(" ")),
  pt: new Set("o os as com e de do da dos das para contra quando que em seu sua é um uma por ao se".split(" ")),
  it: new Set("il lo la gli le con e di del della per contro quando che in è un una da al se".split(" ")),
  fr: new Set("le la les avec et de du des pour contre quand que en est un une par au se si".split(" ")),
};

/**
 * True when text meant for a non-English app reads as English. Counts small
 * function words, which survive in any plan, instead of guessing from names.
 */
export function wrongLanguage(text: string, raw: string): boolean {
  const lang = raw.slice(0, 2).toLowerCase();
  if (lang === "en" || !(lang in OWN_WORDS)) return false;
  const own = OWN_WORDS[lang as Exclude<Lang, "en">];
  let english = 0;
  let native = 0;
  for (const word of text.toLowerCase().match(/[\p{L}']+/gu) ?? []) {
    if (ENGLISH_WORDS.has(word)) english += 1;
    else if (own.has(word)) native += 1;
  }
  return english >= 4 && english > native * 1.5;
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Swaps English move, ability and item names in free text for the official
 * names in the app language ("Parting Shot" → "Última Palabra"). Models write
 * the English names they were given to the tools.
 */
export function nameLocalizer(
  table: TranslationTable | undefined,
  lang: string,
  extra: [string, string][] = [],
): (text: string) => string {
  if (lang === "en") return (text) => text;
  const pairs = new Map<string, string>();
  for (const kind of ["moves", "abilities", "items"] as const) {
    for (const entry of Object.values(table?.[kind] ?? {})) {
      if (!entry) continue;
      const local = localName(entry, lang);
      if (entry.en && local && local !== entry.en && entry.en.length > 3) pairs.set(entry.en, local);
    }
  }
  for (const [en, local] of extra) if (en && local && en !== local) pairs.set(en, local);
  if (pairs.size === 0) return (text) => text;
  const names = [...pairs.keys()].sort((a, b) => b.length - a.length).map(escapeRegex);
  const pattern = new RegExp(`(?<![\\p{L}\\d])(${names.join("|")})(?![\\p{L}\\d])`, "gu");
  return (text) => text.replace(pattern, (name) => pairs.get(name) ?? name);
}

export function localizePlan(plan: GamePlanInput, localize: (text: string) => string): GamePlanInput {
  return {
    summary: plan.summary && localize(plan.summary),
    roles: plan.roles.map((row) => ({ species: row.species, role: localize(row.role) })),
    leads: plan.leads.map((row) => ({ lead: row.lead, when: localize(row.when), why: localize(row.why) })),
    matchups: plan.matchups.map((row) => ({ threat: row.threat, answer: localize(row.answer) })),
    tips: plan.tips.map(localize),
  };
}

const cell = (value: string | null | undefined) =>
  (value ?? "—").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim() || "—";

function table(header: string[], rows: string[][]): string {
  return [
    `| ${header.join(" | ")} |`,
    `|${header.map(() => "---").join("|")}|`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ].join("\n");
}

const SP_ORDER = ["hp", "atk", "def", "spa", "spd", "spe"] as const;

/** The plan as Markdown: headings in the app language and the team table first. */
export function renderGamePlan(input: {
  name: string;
  members: SheetMember[];
  plan: GamePlanInput | null;
  notes?: string;
  text?: (key: GamePlanKey) => string;
}): string {
  const t = input.text ?? englishPlanText;
  const out: string[] = [`## ${t("heading")}: ${input.name}`];
  if (input.plan?.summary) out.push(input.plan.summary);
  if (input.members.length) {
    out.push(
      `### ${t("team")}`,
      table(
        [t("col_pokemon"), t("col_item"), t("col_ability"), t("col_nature"), t("col_moves"), t("col_sp")],
        input.members.map((member) => [
          `**${member.species}**`,
          member.item ?? "—",
          member.ability ?? "—",
          member.nature ?? "—",
          member.moves.filter(Boolean).join(", "),
          SP_ORDER.map((stat) => member.stat_points[stat] ?? 0).join(" / "),
        ]),
      ),
    );
  }
  const plan = input.plan;
  if (plan?.roles.length) {
    out.push(`### ${t("roles")}`, plan.roles.map((row) => `- **${row.species}**: ${row.role}`).join("\n"));
  }
  if (plan?.leads.length) {
    out.push(
      `### ${t("leads")}`,
      table([t("col_lead"), t("col_when"), t("col_why")], plan.leads.map((row) => [`**${row.lead}**`, row.when, row.why])),
    );
  }
  if (plan?.matchups.length) {
    out.push(
      `### ${t("matchups")}`,
      table([t("col_threat"), t("col_answer")], plan.matchups.map((row) => [`**${row.threat}**`, row.answer])),
    );
  }
  if (plan?.tips.length) out.push(`### ${t("tips")}`, plan.tips.map((tip) => `- ${tip}`).join("\n"));
  if (input.notes?.trim()) out.push(input.notes.trim());
  return out.join("\n\n");
}

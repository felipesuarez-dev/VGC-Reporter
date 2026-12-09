import { emptyTeam, emptyTeamMember, type CoachMessage, type Team } from "../types";
import { parseMember } from "./tools";

export type ConversationTeamAction =
  | { kind: "none" }
  | { kind: "select"; id: number }
  | { kind: "load"; team: Team }
  | { kind: "offer"; team: Team };

const speciesKey = (team: Pick<Team, "members">) =>
  team.members
    .map((member) => member.species.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join("|");

export function parseConversationTeam(raw: string | null | undefined): Team | null {
  if (!raw) return null;
  try {
    const team = JSON.parse(raw) as Team;
    return Array.isArray(team?.members) && team.members.some((member) => member?.species?.trim())
      ? team
      : null;
  } catch {
    return null;
  }
}

/**
 * What to do with a conversation's team when it is opened (0.10.0: reopening
 * a conversation lost the team the Coach had built).
 *
 * - A saved team that still exists is selected.
 * - Otherwise it goes into the team in construction, unless that draft holds
 *   a different, unsaved team: then it is offered with a button, so builder
 *   work is never overwritten.
 */
export function conversationTeamAction(
  stored: Team | null,
  draft: Team,
  saved: readonly Pick<Team, "id" | "name" | "members">[],
): ConversationTeamAction {
  if (!stored) return { kind: "none" };
  const savedIds = saved.flatMap((team) => (team.id === null || team.id === undefined ? [] : [team.id]));
  if (stored.id !== null && stored.id !== undefined && savedIds.includes(stored.id)) {
    return { kind: "select", id: stored.id };
  }
  // Built by the Coach and saved later from Mis equipos: same name and Pokémon.
  const twin = saved.find(
    (team) => team.id !== null && team.name.trim() === stored.name.trim() && speciesKey(team) === speciesKey(stored),
  );
  if (twin && twin.id !== null) return { kind: "select", id: twin.id };
  const draftKey = speciesKey(draft);
  if (!draftKey || draftKey === speciesKey(stored) || (draft.id !== null && savedIds.includes(draft.id))) {
    return { kind: "load", team: stored };
  }
  return { kind: "offer", team: stored };
}

/**
 * Conversations from before 0.10.0 never stored the team the Coach built,
 * but the team is in the history: the last `update_team` call. Rebuilds it
 * so reopening an old conversation still brings its team back.
 */
export function teamFromMessages(messages: readonly CoachMessage[]): Team | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const raw = messages[index].tool_calls_json;
    if (!raw) continue;
    let calls: { function?: { name?: string; arguments?: string } }[] = [];
    try {
      calls = JSON.parse(raw);
    } catch {
      continue;
    }
    const call = [...calls].reverse().find((entry) => entry.function?.name === "update_team");
    if (!call) continue;
    try {
      const args = JSON.parse(call.function?.arguments || "{}") as Record<string, unknown>;
      const body = (args.team && typeof args.team === "object" ? args.team : args) as Record<string, unknown>;
      const members = (Array.isArray(body.members) ? body.members : []).map(parseMember).slice(0, 6);
      if (!members.some((member) => member.species)) continue;
      while (members.length < 6) members.push(emptyTeamMember());
      const base = emptyTeam(
        (typeof body.format === "string" && body.format.startsWith("regulation-") ? body.format : "regulation-m-d") as Team["format"],
      );
      return {
        ...base,
        name: typeof body.name === "string" ? body.name : "",
        notes: typeof body.notes === "string" ? body.notes : null,
        members,
      };
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * The team to bring back: the stored one, unless the history has a later
 * `update_team` with other Pokémon. Old conversations stored the team they
 * started with, not the one the Coach built afterwards. Once saved, the stored
 * team matches the history and keeps its id (so it is selected, not copied).
 */
export function latestConversationTeam(
  teamJson: string | null | undefined,
  messages: readonly CoachMessage[],
): Team | null {
  const stored = parseConversationTeam(teamJson);
  const built = teamFromMessages(messages);
  if (built && (!stored || speciesKey(stored) !== speciesKey(built))) return built;
  return stored;
}

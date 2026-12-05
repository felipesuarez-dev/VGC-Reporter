import type { TFunction } from "i18next";
import type { TeamMember } from "../types";

export type TeamRole =
  | "speed_control"
  | "fake_out"
  | "protect"
  | "intimidate"
  | "redirection"
  | "spread"
  | "priority"
  | "weather"
  | "trick_room"
  | "pivot";

export interface RoleAudit {
  role: TeamRole;
  members: string[];
}

export interface TeamAudit {
  roles: RoleAudit[];
  missing: TeamRole[];
}

const ROLE_LABEL: Record<TeamRole, string> = {
  speed_control: "Speed control",
  fake_out: "Fake Out",
  protect: "Protect",
  intimidate: "Intimidate",
  redirection: "Redirection",
  spread: "Spread damage",
  priority: "Priority",
  weather: "Weather",
  trick_room: "Trick Room",
  pivot: "Pivot",
};

const SPEED_MOVES = new Set([
  "tailwind",
  "icy wind",
  "thunder wave",
  "electroweb",
  "bulldoze",
  "rock tomb",
  "scary face",
]);
/** Switch out after acting: keep momentum and re-use Intimidate/Fake Out. */
const PIVOT_MOVES = new Set([
  "u-turn",
  "volt switch",
  "flip turn",
  "parting shot",
  "teleport",
  "chilly reception",
  "shed tail",
]);
const REDIRECT_MOVES = new Set(["follow me", "rage powder"]);
const SPREAD_MOVES = new Set([
  "heat wave",
  "rock slide",
  "earthquake",
  "hyper voice",
  "dazzling gleam",
  "muddy water",
  "snarl",
  "icy wind",
  "make it rain",
  "expanding force",
  "bleakwind storm",
  "wildbolt storm",
  "sandsear storm",
  "matcha gotcha",
]);
const PRIORITY_MOVES = new Set([
  "fake out",
  "sucker punch",
  "grassy glide",
  "aqua jet",
  "ice shard",
  "shadow sneak",
  "extreme speed",
  "bullet punch",
  "accelerock",
  "vacuum wave",
  "feint",
]);
const WEATHER_ABILITIES = new Set([
  "drought",
  "drizzle",
  "sand stream",
  "snow warning",
  "orichalcum pulse",
  "hadron engine",
]);
const WEATHER_MOVES = new Set([
  "sunny day",
  "rain dance",
  "sandstorm",
  "snowscape",
  "chilly reception",
]);

function lower(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function rolesForMember(member: TeamMember): TeamRole[] {
  const moves = new Set(member.moves.map(lower).filter(Boolean));
  const ability = lower(member.ability);
  const roles: TeamRole[] = [];
  if ([...moves].some((move) => SPEED_MOVES.has(move))) roles.push("speed_control");
  if (moves.has("fake out")) roles.push("fake_out");
  if (moves.has("protect") || moves.has("detect")) roles.push("protect");
  if (ability === "intimidate") roles.push("intimidate");
  if ([...moves].some((move) => REDIRECT_MOVES.has(move))) roles.push("redirection");
  if ([...moves].some((move) => SPREAD_MOVES.has(move))) roles.push("spread");
  if ([...moves].some((move) => PRIORITY_MOVES.has(move))) roles.push("priority");
  if (
    WEATHER_ABILITIES.has(ability) ||
    [...moves].some((move) => WEATHER_MOVES.has(move))
  ) {
    roles.push("weather");
  }
  if (moves.has("trick room")) roles.push("trick_room");
  if ([...moves].some((move) => PIVOT_MOVES.has(move))) roles.push("pivot");
  return roles;
}

export function auditTeam(members: TeamMember[]): TeamAudit {
  const roles: RoleAudit[] = (Object.keys(ROLE_LABEL) as TeamRole[]).map((role) => ({
    role,
    members: [],
  }));
  for (const member of members.filter((m) => m.species.trim())) {
    for (const role of rolesForMember(member)) {
      roles.find((entry) => entry.role === role)?.members.push(member.species);
    }
  }
  return {
    roles,
    // A pivot is a nice-to-have, never a gap worth a warning.
    missing: roles
      .filter((entry) => entry.members.length === 0 && entry.role !== "pivot")
      .map((r) => r.role),
  };
}

export function roleLabel(t: TFunction, role: TeamRole): string {
  return t(`team_roles.${role}`, { defaultValue: ROLE_LABEL[role] });
}

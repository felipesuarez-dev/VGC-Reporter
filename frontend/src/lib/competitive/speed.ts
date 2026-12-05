import type { Nature } from "../types";
import { finalStat } from "./stats";

export type SpeedAbility =
  | "swift-swim"
  | "chlorophyll"
  | "sand-rush"
  | "slush-rush"
  | "surge-surfer"
  | "unburden"
  | null;

export interface SpeedModifiers {
  /** Tailwind doubles the stat for the whole side. */
  tailwind?: boolean;
  choiceScarf?: boolean;
  paralysis?: boolean;
  /** Iron Ball / Macho Brace style halving. */
  ironBall?: boolean;
  /** -6..+6 stat stage. */
  stage?: number;
  ability?: SpeedAbility;
  /** Weather that activates a speed ability. */
  weather?: "sun" | "rain" | "sand" | "snow" | null;
  /** Electric Terrain for Surge Surfer. */
  terrain?: "electric" | null;
  /** Consumed-item Unburden doubling. */
  unburden?: boolean;
  /** Trick Room does not change speed; it only reverses move order. */
  trickRoom?: boolean;
}

function stageMultiplier(stage: number): number {
  const clamped = Math.max(-6, Math.min(6, Math.round(stage)));
  return clamped >= 0 ? (2 + clamped) / 2 : 2 / (2 - clamped);
}

/**
 * Effective Speed at level 50 after stages, item, ability and field effects.
 *
 * Trick Room is deliberately NOT applied here: it does not change the stat,
 * only the order in which the stats are compared.
 */
export function effectiveSpeed(stat: number, mods: SpeedModifiers = {}): number {
  let value = stat * stageMultiplier(mods.stage ?? 0);
  if (mods.choiceScarf) value *= 1.5;
  if (mods.unburden) value *= 2;
  if (mods.tailwind) value *= 2;
  if (mods.ability === "swift-swim" && mods.weather === "rain") value *= 2;
  if (mods.ability === "chlorophyll" && mods.weather === "sun") value *= 2;
  if (mods.ability === "sand-rush" && mods.weather === "sand") value *= 2;
  if (mods.ability === "slush-rush" && mods.weather === "snow") value *= 2;
  if (mods.ability === "surge-surfer" && mods.terrain === "electric") value *= 2;
  if (mods.paralysis) value *= 0.5;
  if (mods.ironBall) value *= 0.5;
  return Math.max(1, Math.floor(value));
}

export interface SpNeeded {
  /** Smallest SP that reaches the target, or 32 when unreachable. */
  sp: number;
  speed: number;
  possible: boolean;
}

/**
 * Minimum SP needed to reach `target` speed with the given base, nature and
 * modifiers. Brute force over the 33 legal values: simple, exact, and it
 * naturally handles floor/nature interactions.
 */
export function spNeeded(
  base: number,
  target: number,
  nature: Nature | string | null | undefined,
  mods: SpeedModifiers = {},
): SpNeeded {
  if (target <= 1) return { sp: 0, speed: 1, possible: true };
  for (let sp = 0; sp <= 32; sp += 1) {
    const speed = effectiveSpeed(finalStat("spe", base, sp, nature), mods);
    if (speed >= target) return { sp, speed, possible: true };
  }
  const speed = effectiveSpeed(finalStat("spe", base, 32, nature), mods);
  return { sp: 32, speed, possible: false };
}

/**
 * Under Trick Room the goal is to stay BELOW the rival. Returns the largest SP
 * that keeps our speed at or under `target`.
 */
export function spToStayBelow(
  base: number,
  target: number,
  nature: Nature | string | null | undefined,
  mods: SpeedModifiers = {},
): SpNeeded {
  for (let sp = 32; sp >= 0; sp -= 1) {
    const speed = effectiveSpeed(finalStat("spe", base, sp, nature), mods);
    if (speed <= target) return { sp, speed, possible: true };
  }
  const speed = effectiveSpeed(finalStat("spe", base, 0, nature), mods);
  return { sp: 0, speed, possible: false };
}

/** Highest speed an unmodified species can reach with 32 SP and +Speed. */
export function maxSpeed(base: number): number {
  return effectiveSpeed(finalStat("spe", base, 32, "Timid"));
}

export function minSpeed(base: number): number {
  return effectiveSpeed(finalStat("spe", base, 0, "Brave"));
}

export type SpeedOrder = "first" | "tie" | "second";

export function speedOrder(
  ours: number,
  theirs: number,
  trickRoom = false,
): SpeedOrder {
  if (ours === theirs) return "tie";
  const faster = ours > theirs;
  const first = trickRoom ? !faster : faster;
  return first ? "first" : "second";
}

export interface TurnActor {
  speed: number;
  /** Priority bracket of the move used this turn (Fake Out +3, Protect +4…). */
  priority: number;
}

/**
 * Who acts first this turn. Priority brackets come before Speed; Trick Room
 * only reverses the order inside a bracket, never across brackets.
 */
export function turnOrder(
  ours: TurnActor,
  theirs: TurnActor,
  trickRoom = false,
): SpeedOrder {
  if (ours.priority !== theirs.priority) {
    return ours.priority > theirs.priority ? "first" : "second";
  }
  return speedOrder(ours.speed, theirs.speed, trickRoom);
}

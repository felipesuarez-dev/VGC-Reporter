import { Field, type Pokemon as CalcPokemon, type State } from "@smogon/calc";
import type { TeamMember } from "../types";
import { bestDamage, speedFor, type DamageState, type KoClass, type MoveIndex } from "./calc";
import type { LabFieldState } from "./field";
import { isMegaHolder, type MegaStoneIndex } from "./mega";
import type { PlanCandidate } from "./plan";
import { turnOrder, type SpeedOrder } from "./speed";

export interface MatchupMember {
  member: TeamMember;
  calc: CalcPokemon | null;
}

export interface MatchupCell {
  out: number | null;
  outMove: string | null;
  outState: DamageState;
  outKo: KoClass | null;
  incoming: number | null;
  incomingMove: string | null;
  incomingState: DamageState;
  incomingKo: KoClass | null;
  /** Who acts first when both use their best move (priority, then Speed). */
  order: SpeedOrder;
}

const UNKNOWN_CELL: MatchupCell = {
  out: null,
  outMove: null,
  outState: "unknown",
  outKo: null,
  incoming: null,
  incomingMove: null,
  incomingState: "unknown",
  incomingKo: null,
  order: "tie",
};

/** Field-wide conditions shared by both sides, in `@smogon/calc` shape. */
export function sharedField(field: LabFieldState): Partial<State.Field> {
  return {
    weather: field.weather ?? undefined,
    terrain: field.terrain ?? undefined,
    isGravity: field.gravity,
    isFairyAura: field.fairyAura,
    isDarkAura: field.darkAura,
    isAuraBreak: field.auraBreak,
    isBeadsOfRuin: field.beadsOfRuin,
    isSwordOfRuin: field.swordOfRuin,
    isTabletsOfRuin: field.tabletsOfRuin,
    isVesselOfRuin: field.vesselOfRuin,
  };
}

function sideField(field: LabFieldState, attacker: "mine" | "rival"): Field {
  const ours = attacker === "mine";
  const calcField = new Field(sharedField(field));
  calcField.attackerSide.isHelpingHand = ours ? field.helpingHandMine : field.helpingHandRival;
  calcField.defenderSide.isReflect = ours ? field.reflectRival : field.reflectMine;
  calcField.defenderSide.isLightScreen = ours ? field.lightScreenRival : field.lightScreenMine;
  calcField.defenderSide.isAuroraVeil = ours ? field.auroraVeilRival : field.auroraVeilMine;
  calcField.defenderSide.isFriendGuard = ours ? field.friendGuardRival : field.friendGuardMine;
  return calcField;
}

/** Every one of our members against every rival member. */
export function buildMatrix(
  mine: readonly MatchupMember[],
  rival: readonly MatchupMember[],
  field: LabFieldState,
  moveIndex: MoveIndex,
): MatchupCell[][] {
  const ourField = sideField(field, "mine");
  const theirField = sideField(field, "rival");
  return mine.map((ours) =>
    rival.map((theirs) => {
      if (!ours.calc || !theirs.calc) return UNKNOWN_CELL;
      const out = bestDamage(
        ours.calc,
        theirs.calc,
        ours.member.moves,
        ourField,
        moveIndex,
        field.damageMode,
        field.crit,
        field.intimidateRival,
      );
      const incoming = bestDamage(
        theirs.calc,
        ours.calc,
        theirs.member.moves,
        theirField,
        moveIndex,
        field.damageMode,
        field.crit,
        field.intimidateMine,
      );
      return {
        out: out.pct,
        outMove: out.move,
        outState: out.state,
        outKo: out.koClass,
        incoming: incoming.pct,
        incomingMove: incoming.move,
        incomingState: incoming.state,
        incomingKo: incoming.koClass,
        order: turnOrder(
          { speed: speedFor(ours.calc, ours.member, field, "mine"), priority: out.priority },
          { speed: speedFor(theirs.calc, theirs.member, field, "rival"), priority: incoming.priority },
          field.trickRoom,
        ),
      };
    }),
  );
}

/** Damage beyond a KO says nothing more; capping keeps one 300% hit from
 * outweighing several useful matchups in the average. */
const DAMAGE_CAP = 100;
/** Damage taken weighs a bit less than damage dealt: bringing pressure wins. */
const INCOMING_WEIGHT = 0.8;
/** Points per rival this member outspeeds (or out-prioritises). */
const SPEED_WIN_POINTS = 3;

function cappedAverage(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + Math.min(DAMAGE_CAP, v), 0) / values.length;
}

/** Turns each row of the matrix into a candidate for the bring-4 plan. */
export function scoreCandidates(
  mine: readonly MatchupMember[],
  matrix: readonly MatchupCell[][],
  megaStones: MegaStoneIndex,
): PlanCandidate[] {
  return mine.map((entry, index) => {
    const row = matrix[index] ?? [];
    const valid = row.filter((cell) => cell.out !== null && cell.incoming !== null);
    const out = cappedAverage(valid.map((cell) => cell.out ?? 0));
    const incoming = cappedAverage(valid.map((cell) => cell.incoming ?? 0));
    const speedWins = row.filter((cell) => cell.order === "first").length;
    return {
      id: entry.member.species,
      score: out - incoming * INCOMING_WEIGHT + speedWins * SPEED_WIN_POINTS,
      mega: isMegaHolder(entry.member, megaStones),
    };
  });
}

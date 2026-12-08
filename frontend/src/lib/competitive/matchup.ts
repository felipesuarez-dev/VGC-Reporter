import { Field, type Pokemon as CalcPokemon, type State } from "@smogon/calc";
import type { TeamMember } from "../types";
import { bestDamage, priorityMoves, speedFor, type DamageState, type KoClass, type MoveIndex } from "./calc";
import { entryTerrain, type LabFieldState } from "./field";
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
  /**
   * The rival wins this 1v1: it KOs this member before it acts (best move
   * while moving first, or a priority move such as Grassy Glide on Grassy
   * Terrain), or it KOs it while this member cannot KO back.
   */
  threatened?: boolean;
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
  threatened: false,
};

const KOS: readonly (KoClass | null)[] = ["guaranteed", "possible"];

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
      // A priority move that KOs beats any Speed tier (0.10.0: Basculegion was
      // recommended as a lead into Rillaboom's Grassy Glide).
      // With no terrain chosen, a terrain setter still brings its own on
      // entry: judge its priority with it (Grassy Surge → Grassy Glide).
      const setterTerrain = field.terrain ? null : entryTerrain(theirs.member.ability);
      const priorityField = setterTerrain ? sideField({ ...field, terrain: setterTerrain }, "rival") : theirField;
      const quick = priorityMoves(theirs.member.moves, priorityField, moveIndex);
      const priorityHit =
        quick.length > 0
          ? bestDamage(theirs.calc, ours.calc, quick, priorityField, moveIndex, field.damageMode, field.crit, field.intimidateMine)
          : null;
      const order = turnOrder(
        { speed: speedFor(ours.calc, ours.member, field, "mine"), priority: out.priority },
        { speed: speedFor(theirs.calc, theirs.member, field, "rival"), priority: incoming.priority },
        field.trickRoom,
      );
      // Losing the 1v1 also counts: it KOs us and we cannot KO it back
      // (Scarf Basculegion outspeeds Rillaboom but its Water hit is resisted).
      const threatened =
        (order !== "first" && KOS.includes(incoming.koClass)) ||
        (KOS.includes(incoming.koClass) && !KOS.includes(out.koClass)) ||
        (priorityHit !== null && KOS.includes(priorityHit.koClass) && (priorityHit.priority ?? 0) > (out.priority ?? 0));
      return {
        threatened,
        out: out.pct,
        outMove: out.move,
        outState: out.state,
        outKo: out.koClass,
        incoming: incoming.pct,
        incomingMove: incoming.move,
        incomingState: incoming.state,
        incomingKo: incoming.koClass,
        order,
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

/** Lead score lost per rival that KOs this member before it acts. */
const LEAD_THREAT_PENALTY = 25;
/** A likely rival lead counts this many times: it is on the field turn 1. */
const LIKELY_LEAD_WEIGHT = 2;
/** Lead score gained per rival this member KOs before it can act. */
const LEAD_WIN_POINTS = 8;

export interface ScoreContext {
  /** Rival members, in matrix column order (for names in the reasons). */
  rival?: readonly MatchupMember[];
  /** Species the rival most likely leads with (team preview estimate). */
  rivalLeads?: readonly string[];
}

/**
 * Turns each row of the matrix into a candidate for the bring-4 plan. The
 * bring score is the average matchup; the lead score also asks "what does
 * this member face on turn 1": a member the rival's likely leads KO before it
 * moves is a bad lead even if it averages well against the six.
 */
export function scoreCandidates(
  mine: readonly MatchupMember[],
  matrix: readonly MatchupCell[][],
  megaStones: MegaStoneIndex,
  context: ScoreContext = {},
): PlanCandidate[] {
  const leads = new Set(context.rivalLeads ?? []);
  return mine.map((entry, index) => {
    const row = matrix[index] ?? [];
    const valid = row.filter((cell) => cell.out !== null && cell.incoming !== null);
    const out = cappedAverage(valid.map((cell) => cell.out ?? 0));
    const incoming = cappedAverage(valid.map((cell) => cell.incoming ?? 0));
    const speedWins = row.filter((cell) => cell.order === "first").length;
    const score = out - incoming * INCOMING_WEIGHT + speedWins * SPEED_WIN_POINTS;
    const name = (col: number) => context.rival?.[col]?.member.species ?? `#${col + 1}`;
    const weight = (col: number) => (leads.has(name(col)) ? LIKELY_LEAD_WEIGHT : 1);
    const threats: string[] = [];
    const beats: string[] = [];
    let penalty = 0;
    let wins = 0;
    row.forEach((cell, col) => {
      if (cell.threatened) {
        threats.push(name(col));
        penalty += weight(col);
      } else if (cell.order === "first" && KOS.includes(cell.outKo)) {
        beats.push(name(col));
        wins += weight(col);
      }
    });
    const leadThreats = leads.size > 0 ? threats.filter((species) => leads.has(species)).length : threats.length;
    return {
      id: entry.member.species,
      score,
      leadScore: score - penalty * LEAD_THREAT_PENALTY + wins * LEAD_WIN_POINTS,
      // Losing turn 1 to a likely lead (or to two rivals when the leads are
      // unknown) rules a member out as a lead; it can still come in later.
      leadBlocked: leads.size > 0 ? leadThreats >= 1 : leadThreats >= 2,
      threats,
      beats,
      mega: isMegaHolder(entry.member, megaStones),
    };
  });
}

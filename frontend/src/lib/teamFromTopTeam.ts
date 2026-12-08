import type { TFunction } from "i18next";
import {
  ALL_NATURES,
  canonicalSpeciesId,
  emptyTeamMember,
  type BuildMode,
  type DecklistPokemon,
  type Format,
  type Nature,
  type OfficialTournamentBuild,
  type Team,
  type TeamMember,
  type TopTeam,
} from "./types";
import { evsToStatPoints } from "./champions";

function asNature(value: string | null | undefined): Nature | null {
  if (!value) return null;
  const match = ALL_NATURES.find(
    (nature) => nature.toLowerCase() === value.toLowerCase(),
  );
  return match ?? null;
}

/**
 * Converts a source team (PokéBase, Labmaus, Limitless) into the app's Team
 * shape. Shared by Top Teams, the Lab handoff and the Coach prefill so the
 * three destinations see exactly the same sets.
 */
export function topTeamToDraft(
  top: TopTeam,
  format: Format,
  mode: BuildMode = "champions",
): Team {
  const validMembers = top.members.filter(
    (member) => member && member.species && member.species.length > 0,
  );
  const members: TeamMember[] = Array.from({ length: 6 }, (_, index) => {
    const source = validMembers[index];
    if (!source) return emptyTeamMember();
    const evs = source.evs
      ? {
          hp: source.evs.hp,
          atk: source.evs.atk,
          def: source.evs.def,
          spa: source.evs.spa,
          spd: source.evs.spd,
          spe: source.evs.spe,
        }
      : { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
    return {
      ...emptyTeamMember(source.species),
      item: source.item ?? null,
      ability: source.ability ?? null,
      nature: asNature(source.nature),
      moves: (source.moves ?? []).filter((move) => move && move.length > 0),
      evs,
      stat_points: evsToStatPoints(evs),
      level: source.level ?? 50,
    };
  });
  const name = top.player
    ? `${top.player} — ${top.tournament}`
    : top.tournament;
  return {
    id: null,
    name,
    format,
    build_mode: mode,
    notes: null,
    favorite: false,
    members,
    created_at: null,
    updated_at: null,
  };
}

/**
 * Fills moves on a PokéData decklist from PokéBase's tournament `builds`.
 * The result is marked `moves_estimated` so the tooltip says "aggregate set"
 * instead of pretending the exact four moves were published.
 */
export function enrichDecklist(
  decklist: DecklistPokemon[],
  builds: OfficialTournamentBuild[],
): DecklistPokemon[] {
  if (builds.length === 0 || decklist.length === 0) return decklist;
  const index = new Map(
    builds.map((build) => [canonicalSpeciesId(build.slug), build]),
  );
  return decklist.map((pokemon) => {
    if (pokemon.moves.length > 0) return pokemon;
    const build = index.get(canonicalSpeciesId(pokemon.id ?? pokemon.name));
    if (!build) return pokemon;
    return {
      ...pokemon,
      ability:
        pokemon.ability ??
        build.abilities[0]?.name ??
        null,
      moves: build.moves.slice(0, 4).map((move) => move.name),
      moves_estimated: true,
    };
  });
}

/** Human-readable list of the fields a source team does not publish. */
export function computeMissingFields(team: Team, t: TFunction): string[] {
  const missing: string[] = [];
  team.members.forEach((member, index) => {
    if (!member.species) return;
    const slot = `${index + 1}. ${member.species}`;
    if (!member.nature) {
      missing.push(
        t("team_builder.import_incomplete.missing_nature", { slot }),
      );
    }
    const evSum =
      member.evs.hp +
      member.evs.atk +
      member.evs.def +
      member.evs.spa +
      member.evs.spd +
      member.evs.spe;
    if (evSum === 0) {
      missing.push(t("team_builder.import_incomplete.missing_evs", { slot }));
    }
    if (!member.ability) {
      missing.push(
        t("team_builder.import_incomplete.missing_ability", { slot }),
      );
    }
    if (!member.item) {
      missing.push(t("team_builder.import_incomplete.missing_item", { slot }));
    }
    if (member.moves.filter((move) => move && move.length > 0).length < 4) {
      missing.push(
        t("team_builder.import_incomplete.missing_moves", { slot }),
      );
    }
  });
  return missing;
}

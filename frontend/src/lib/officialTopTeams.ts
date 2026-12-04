import type { OfficialTournamentTeams, TopTeam } from "./types";

/**
 * Converts a PokéBase top-cut payload into the shared TopTeam shape used by
 * Top Equipos and the Laboratorio. Teams with fewer than three Pokémon are
 * ignored: they are incomplete and would distort a matchup.
 */
export function officialTopTeams(data: OfficialTournamentTeams): TopTeam[] {
  return data.teams.flatMap((team) => {
    const members = team.pokemon.map((pokemon) => ({
      species: pokemon.name,
      sprite_url: pokemon.sprite_url,
      sprite_fallback_url: pokemon.sprite_fallback_url,
      home_sprite_url: pokemon.home_sprite_url,
      item: pokemon.item,
      tera_type: pokemon.tera_type,
      ability: pokemon.ability,
      nature: null,
      moves: pokemon.moves,
      level: null,
      evs: null,
      ivs: null,
    }));
    if (members.length < 3) return [];
    return [
      {
        tournament: data.tournament_name,
        placing: team.placing,
        player: team.player_name,
        country: team.country,
        record: team.record,
        members,
        provider: "official",
        community: false,
        official: true,
        source_url: data.source_url,
        shared_at: data.tournament_date,
      },
    ];
  });
}

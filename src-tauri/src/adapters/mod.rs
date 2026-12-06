pub mod championships_client;
pub mod champteams_client;
pub mod gen9_supplement;
pub mod http_client;
pub mod infovgc_client;
pub mod labmaus_client;
pub mod limitless_client;
pub mod metavgc_client;
pub mod official_event_client;
pub mod official_regulation_client;
pub mod official_stream_client;
pub mod pikalytics_client;
pub mod pkmn_data_client;
pub mod pokeapi_client;
pub mod pokebase_client;
pub mod pokedata_client;
pub mod pokeos_client;
pub mod pokepaste_client;
pub mod showdown_client;
pub mod smogon_client;
pub mod sprite_resolver;
pub mod victoryroad_client;

pub use championships_client::{
    ChampionshipDetails, ChampionshipEvent, ChampionshipWinner, ChampionshipsClient,
};
pub use champteams_client::{ChampteamsClient, ChampteamsTierList};
pub use http_client::HttpClient;
pub use infovgc_client::{InfovgcClient, InfovgcCore, InfovgcSummary, InfovgcUsageRow};
pub use labmaus_client::{
    LabmausClient, LabmausDiscoverTeam, LabmausTournament, LabmausTrend, TrendDirection,
};
pub use limitless_client::{
    LimitlessClient, LimitlessDecklistEntry, LimitlessRecord, LimitlessStanding,
    LimitlessTournamentSummary, LimitlessUpcoming,
};
pub use metavgc_client::{MetaVgcClient, MetaVgcCore, MetaVgcPage};
pub use official_event_client::OfficialEventClient;
pub use official_regulation_client::OfficialRegulationClient;
pub use official_stream_client::OfficialStreamClient;
pub use pikalytics_client::PikalyticsClient;
pub use pkmn_data_client::PkmnDataClient;
pub use pokeapi_client::{LocalizedDescription, LocalizedName, PokeApiClient, TranslationTable};
pub use pokebase_client::{
    PokebaseBuild, PokebaseClient, PokebasePage, PokebaseTeamCard, PokebaseTeamPokemon,
    PokebaseTournamentRef, PokebaseTournamentTeam,
};
pub use pokedata_client::{
    PokedataClient, PokedataDivision, PokedataEvent, PokedataStanding, PokedataStandings,
    PokedataTeam, PokedataTeamPokemon, PokedataTopCut, PokedataTopCutMatch, PokedataTopCutPlayer,
    PokedataTopCutRound,
};
pub use pokeos_client::{
    PokeosClient, PokeosPokemonData, PokeosTeammate, PokeosUsage, PokeosUsageEntry,
};
pub use pokepaste_client::{parse_pokepaste_export, PokepasteClient, ShowdownEntry, StatSpread};
pub use showdown_client::{ShowdownClient, ShowdownDescriptionMaps, ShowdownPokedex};
pub use smogon_client::SmogonClient;
pub use sprite_resolver::{
    fallback_sprite_url, fallback_sprite_url_parts, primary_sprite_url, primary_sprite_url_parts,
    sprite_slug_parts, sprite_url,
};
pub use victoryroad_client::VictoryRoadClient;

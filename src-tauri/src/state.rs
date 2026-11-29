use crate::adapters::ChampteamsClient;
use crate::adapters::{
    ChampionshipsClient, HttpClient, InfovgcClient, LabmausClient, LimitlessClient, MetaVgcClient,
    OfficialEventClient, OfficialRegulationClient, OfficialStreamClient, PikalyticsClient,
    PkmnDataClient, PokeApiClient, PokebaseClient, PokedataClient, PokeosClient, PokepasteClient,
    ShowdownClient, SmogonClient,
};
use crate::error::AppError;
use crate::services::coach_secret::{default_store, FileSecretStore};
use crate::services::coach_service::CoachService;
use crate::services::meta_service::MetaServiceDeps;
use crate::services::{
    ChampionsReportService, MetaService, PikalyticsService, PokedexService, RegulationService,
    SetsService, SyncManager, TeamService, TopTeamsService, TranslationsService, TrendingService,
    UpcomingTournamentsService, UpdaterService,
};
use crate::storage::{init_pool, CacheRepo, CoachRepo, DbPool, SettingsRepo, TeamRepo};
use std::path::Path;
use std::sync::Arc;

pub struct AppState {
    pub db: DbPool,
    pub meta: MetaService,
    pub pokedex: Arc<PokedexService>,
    pub sets: SetsService,
    pub teams: TeamService,
    pub top_teams: TopTeamsService,
    pub champions: ChampionsReportService,
    pub upcoming: UpcomingTournamentsService,
    pub translations: TranslationsService,
    pub pikalytics: PikalyticsService,
    pub trending: TrendingService,
    pub updater: UpdaterService,
    pub regulations: RegulationService,
    pub settings: Arc<SettingsRepo>,
    pub sync: SyncManager,
    pub coach: CoachService,
}

impl AppState {
    pub fn bootstrap(db_path: &Path) -> Result<Self, AppError> {
        let pool = init_pool(db_path)?;
        let cache = Arc::new(CacheRepo::new(pool.clone()));
        let settings = Arc::new(SettingsRepo::new(pool.clone()));
        let team_repo = Arc::new(TeamRepo::new(pool.clone()));
        let coach_repo = CoachRepo::new(pool.clone());
        let app_data_dir = db_path.parent().unwrap_or(Path::new("."));
        let coach_secret = default_store(app_data_dir)?;
        let coach_fallback = FileSecretStore::new(app_data_dir)?;

        let http = Arc::new(HttpClient::new(cache.clone())?);
        let showdown = ShowdownClient::new((*http).clone());
        let limitless = LimitlessClient::new((*http).clone());
        let pokedata = PokedataClient::new(http.clone());
        let smogon = SmogonClient::new((*http).clone());
        let pkmn = PkmnDataClient::new((*http).clone());
        let pokeapi = PokeApiClient::new((*http).clone());
        let pikalytics_client = PikalyticsClient::new((*http).clone());
        let labmaus = LabmausClient::new(http.clone());
        let infovgc = InfovgcClient::new(http.clone());
        let metavgc = MetaVgcClient::new(http.clone());
        let pokeos = PokeosClient::new(http.clone());
        let official_regulations = OfficialRegulationClient::new(http.clone());
        let official_stream = OfficialStreamClient::new(http.clone());
        let official_event = OfficialEventClient::new(http.clone());
        let championships = ChampionshipsClient::new(http.clone());
        let champteams = ChampteamsClient::new(http.clone());
        let pokebase = PokebaseClient::new(http.clone());
        let pokepaste = PokepasteClient::new(http.clone());

        let pokedex = Arc::new(PokedexService::new(
            showdown.clone(),
            pokeapi.clone(),
            cache.clone(),
        ));
        let meta = MetaService::new(MetaServiceDeps {
            infovgc,
            labmaus: labmaus.clone(),
            champteams: champteams.clone(),
            pokepaste: pokepaste.clone(),
            limitless: limitless.clone(),
            metavgc,
            pokeos,
            smogon: smogon.clone(),
            pokedex: pokedex.clone(),
            cache: cache.clone(),
            settings: settings.clone(),
        });
        let sets = SetsService::new(pkmn.clone(), cache.clone());
        let teams = TeamService::new(team_repo);
        let top_teams = TopTeamsService::new(
            labmaus.clone(),
            pokepaste.clone(),
            limitless.clone(),
            pokebase.clone(),
            pokedex.clone(),
            cache.clone(),
        );
        let champions =
            ChampionsReportService::new(limitless.clone(), pokedex.clone(), championships.clone());
        let upcoming = UpcomingTournamentsService::new(
            limitless.clone(),
            pokedata,
            pokebase,
            official_event,
            championships,
        );
        let translations = TranslationsService::new(pokeapi);
        let pikalytics = PikalyticsService::new(pikalytics_client, cache.clone(), pokedex.clone());
        let trending = TrendingService::new(labmaus.clone(), cache.clone(), settings.clone());
        let updater = UpdaterService::new(http.clone());
        let regulations =
            RegulationService::new(official_regulations, official_stream, labmaus.clone());
        let coach = CoachService::new(
            coach_repo,
            coach_secret.into(),
            coach_fallback,
            settings.clone(),
        )?;

        Ok(Self {
            db: pool,
            meta,
            pokedex,
            sets,
            teams,
            top_teams,
            champions,
            upcoming,
            translations,
            pikalytics,
            trending,
            updater,
            regulations,
            settings,
            sync: SyncManager::new(),
            coach,
        })
    }
}

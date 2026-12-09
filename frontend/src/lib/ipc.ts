import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import type {
  DiscordStatus,
  SourceId,
  ChampionsReport,
  ChampionsSearchHit,
  CoachConversation,
  CoachConversationDetail,
  CoachModel,
  CoachStatus,
  EntityDescriptions,
  Format,
  MegaStone,
  WeeklyTrends,
  MetaOverview,
  MetaSnapshot,
  MoveSummary,
  LiveStreamScreen,
  OfficialEventDetails,
  OfficialLiveStream,
  OfficialStandingsPage,
  OfficialTournamentDetail,
  OfficialTournamentTeams,
  PikalyticsEntry,
  Pokemon,
  PokemonType,
  RegulationChange,
  RegulationInfo,
  RegulationNewsItem,
  RegulationSyncStatus,
  SetsBundle,
  Team,
  TopTeamsReport,
  SyncBundle,
  SyncImportResult,
  SyncSendOptions,
  SyncSendSelection,
  SyncSession,
  SyncSessionStatus,
  TournamentStanding,
  TranslationTable,
  TrendingReport,
  UpcomingTournament,
  UpdateInfo,
  Violation,
} from "./types";

export interface AppErrorShape {
  kind: string;
  message: string;
}

export class AppError extends Error {
  kind: string;
  constructor(kind: string, message: string) {
    super(message);
    this.kind = kind;
  }
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await tauriInvoke<T>(cmd, args);
  } catch (e) {
    if (typeof e === "object" && e !== null && "kind" in e && "message" in e) {
      const err = e as AppErrorShape;
      throw new AppError(err.kind, err.message);
    }
    throw new AppError("unknown", String(e));
  }
}

export const ipc = {
  getMetaStats: (
    format: Format,
    tournamentCount?: number,
    source?: SourceId | null,
    from?: string | null,
    to?: string | null,
  ) =>
    call<MetaSnapshot>("get_meta_stats", {
      format,
      tournamentCount,
      // undefined would be dropped by the IPC bridge; null reaches Rust as the
      // None that means "merge every source".
      source: source ?? null,
      from: from ?? null,
      to: to ?? null,
    }),
  getMetaOverview: (
    format: Format,
    tournamentCount?: number,
    source?: SourceId | null,
    from?: string | null,
    to?: string | null,
  ) =>
    call<MetaOverview>("get_meta_overview", {
      format,
      tournamentCount,
      source: source ?? null,
      from: from ?? null,
      to: to ?? null,
    }),
  coachStatus: () => call<CoachStatus>("coach_status"),
  coachSetKey: (providerId: string, key: string) =>
    call<CoachStatus>("coach_set_key", { providerId, key }),
  coachSetProvider: (providerId: string) =>
    call<CoachStatus>("coach_set_provider", { providerId }),
  coachDeleteKey: (providerId: string) =>
    call<CoachStatus>("coach_delete_key", { providerId }),
  coachModels: () => call<CoachModel[]>("coach_models"),
  coachUsage: () => call<string | null>("coach_usage"),
  coachSetPreference: (model: string, effort?: string | null) =>
    call<CoachStatus>("coach_set_preference", {
      model,
      effort: effort ?? null,
    }),
  coachListConversations: () =>
    call<CoachConversation[]>("coach_list_conversations"),
  coachSetConversationTeam: (id: string, teamJson: string) =>
    call<void>("coach_set_conversation_team", { id, teamJson }),
  coachCreateConversation: (teamJson?: string | null) =>
    call<CoachConversation>("coach_create_conversation", {
      teamJson: teamJson ?? null,
    }),
  coachRenameConversation: (id: string, title: string) =>
    call<CoachConversation>("coach_rename_conversation", { id, title }),
  coachDeleteConversation: (id: string) =>
    call<void>("coach_delete_conversation", { id }),
  coachGetConversation: (id: string) =>
    call<CoachConversationDetail | null>("coach_get_conversation", { id }),
  coachSend: (
    id: string,
    content: string,
    model: string,
    effort?: string | null,
    mode?: "plan" | "build",
    language?: string,
  ) =>
    call<void>("coach_send", {
      id,
      content,
      model,
      effort: effort ?? null,
      mode: mode ?? "plan",
      language: language ?? null,
    }),
  coachAbort: (id: string) => call<void>("coach_abort", { id }),
  coachTruncate: (id: string, messageId: number) =>
    call<void>("coach_truncate", { id, messageId }),
  coachToolResult: (callId: string, result: unknown) =>
    call<void>("coach_tool_result", { callId, result }),
  openLogsFolder: () => call<void>("open_logs_folder"),
  listPokemon: () => call<Pokemon[]>("list_pokemon"),
  searchPokemon: (query?: string, typeFilter?: PokemonType) =>
    call<Pokemon[]>("search_pokemon", { query, typeFilter }),
  getPokemon: (id: string) => call<Pokemon>("get_pokemon", { id }),
  saveTeam: (team: Team) => call<number>("save_team", { team }),
  listTeams: () => call<Team[]>("list_teams"),
  getTeam: (id: number) => call<Team>("get_team", { id }),
  deleteTeam: (id: number) => call<void>("delete_team", { id }),
  discordSetActivity: (details: string | null, githubLabel = "", downloadLabel = "") =>
    call<DiscordStatus>("discord_set_activity", { details, githubLabel, downloadLabel }),
  discordConfigured: () => call<boolean>("discord_configured"),
  setTeamFavorite: (id: number, favorite: boolean) =>
    call<void>("set_team_favorite", { id, favorite }),
  importShowdownText: (text: string) =>
    call<Team>("import_showdown_text", { text }),
  exportTeamToShowdown: (team: Team) =>
    call<string>("export_team_to_showdown", { team }),
  validateTeam: (team: Team, regulation: string) =>
    call<Violation[]>("validate_team", { team, regulation }),
  getRegulations: () => call<RegulationInfo[]>("get_regulations"),
  getRegulationStatus: () => call<RegulationSyncStatus>("get_regulation_status"),
  getRegulationTransition: () =>
    call<RegulationChange | null>("get_regulation_transition"),
  getRegulationNews: (force = false, language = "en") =>
    call<RegulationNewsItem[]>("get_regulation_news", { force, language }),
  getOfficialLiveStream: (force = false) =>
    call<OfficialLiveStream | null>("get_official_live_stream", { force }),
  getLiveStreams: (force = false) =>
    call<LiveStreamScreen[]>("get_live_streams", { force }),
  refreshRegulations: (force = true) =>
    call<RegulationInfo[]>("refresh_regulations", { force }),
  getAllowedSpecies: (format: Format) =>
    call<string[]>("get_allowed_species", { format }),
  getAllowedItems: (format: Format) =>
    call<string[]>("get_allowed_items", { format }),
  getAllowedMoves: (format: Format) =>
    call<string[]>("get_allowed_moves", { format }),
  getTopTeams: (
    format: Format,
    limit = 20,
    source?: string | null,
    from?: string | null,
    to?: string | null,
  ) =>
    call<TopTeamsReport>("get_top_teams", {
      format,
      limit,
      source: source ?? null,
      from: from ?? null,
      to: to ?? null,
    }),
  saveTopTeamsMarkdown: (format: Format, limit: number, path: string) =>
    call<void>("save_top_teams_markdown", { format, limit, path }),
  listItems: () => call<string[]>("list_items"),
  listMegaStones: () => call<MegaStone[]>("list_mega_stones"),
  listMoves: () => call<string[]>("list_moves"),
  listAbilities: () => call<string[]>("list_abilities"),
  listMovesForSpecies: (species: string) =>
    call<MoveSummary[]>("list_moves_for_species", { species }),
  getPokemonSets: (species: string) =>
    call<SetsBundle>("get_pokemon_sets", { species }),
  getEntityDescriptions: () =>
    call<EntityDescriptions>("get_entity_descriptions"),
  getLearnsetsIndex: () =>
    call<Record<string, string[]>>("get_learnsets_index"),
  getMoveCatalog: () =>
    call<Record<string, MoveSummary>>("get_move_catalog"),
  getPikalyticsEntry: (species: string, lang: string) =>
    call<PikalyticsEntry>("get_pikalytics_entry", { species, lang }),
  listChampionsTournaments: (
    format?: Format,
    limit?: number,
    from?: string | null,
    to?: string | null,
  ) =>
    call<ChampionsReport>("list_champions_tournaments", {
      format,
      limit,
      from: from ?? null,
      to: to ?? null,
    }),
  getTournamentStandings: (id: string) =>
    call<TournamentStanding[]>("get_tournament_standings", { id }),
  searchChampions: (query: string, format?: Format, limit?: number) =>
    call<ChampionsSearchHit[]>("search_champions", { query, format, limit }),
  listUpcomingTournaments: (country?: string | null) =>
    call<UpcomingTournament[]>("list_upcoming_tournaments", {
      country: country ?? null,
    }),
  getOfficialEventDetails: (url: string) =>
    call<OfficialEventDetails>("get_official_event_details", { url }),
  getOfficialTournamentStandings: (
    url: string,
    start = 0,
    size = 32,
    name?: string | null,
    date?: string | null,
  ) =>
    call<OfficialStandingsPage>("get_official_tournament_standings", {
      url,
      start,
      size,
      name: name ?? null,
      date: date ?? null,
    }),
  getOfficialTournamentTeams: (
    name: string,
    date?: string | null,
    division?: string | null,
  ) =>
    call<OfficialTournamentTeams | null>("get_official_tournament_teams", {
      name,
      date: date ?? null,
      division: division ?? null,
    }),
  getOfficialTournamentDetail: (name: string, date?: string | null) =>
    call<OfficialTournamentDetail | null>("get_official_tournament_detail", {
      name,
      date: date ?? null,
    }),
  getSettings: () => call<Record<string, string>>("get_settings"),
  setSetting: (key: string, value: string) =>
    call<void>("set_setting", { key, value }),
  getTranslationTable: () => call<TranslationTable>("get_translation_table"),
  getMetaTrends: (format: Format, weeks?: number) =>
    call<WeeklyTrends>("get_meta_trends", { format, weeks: weeks ?? null }),
  getTrending: (format: Format) =>
    call<TrendingReport>("get_trending", { format }),
  checkForAppUpdate: () =>
    call<UpdateInfo | null>("check_for_app_update"),
  downloadAndroidUpdate: (
    requestId: string,
    url: string,
    expectedSize: number,
    expectedSha256: string,
  ) =>
    call<string>("download_android_update", {
      requestId,
      url,
      expectedSize,
      expectedSha256,
    }),
  cancelAndroidUpdate: (requestId: string) =>
    call<boolean>("cancel_android_update", { requestId }),
  installAndroidUpdate: (path: string) =>
    call<void>("install_android_update", { path }),
  syncSendOptions: () => call<SyncSendOptions>("sync_send_options"),
  syncStartSend: (uiJson: string, selection: SyncSendSelection) =>
    call<SyncSession>("sync_start_send", { uiJson, selection }),
  syncSessionStatus: (code: string) =>
    call<SyncSessionStatus>("sync_session_status", { code }),
  syncCancel: (code: string) =>
    call<SyncSessionStatus>("sync_cancel", { code }),
  syncFetch: (ticket: string) => call<SyncBundle>("sync_fetch", { ticket }),
  syncFetchByCode: (code: string) =>
    call<SyncBundle>("sync_fetch_by_code", { code }),
  syncImport: (bundle: SyncBundle, code?: string | null) =>
    call<SyncImportResult>("sync_import", { bundle, code: code ?? null }),
};

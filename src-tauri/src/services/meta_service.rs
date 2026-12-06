use crate::adapters::labmaus_client::{LabmausDiscoverTeam, LabmausTournament};
use crate::adapters::limitless_client::{LimitlessDecklistEntry, LimitlessStanding};
use crate::adapters::smogon_client::{ChaosStats, SmogonClient};
use crate::adapters::sprite_resolver::{
    canonical_display_name, canonical_id, fallback_sprite_url, primary_sprite_url,
};
use crate::adapters::{
    ChampteamsClient, InfovgcClient, LabmausClient, LimitlessClient, MetaVgcClient, PokeosClient,
    PokepasteClient, ShowdownEntry,
};
use crate::config;
use crate::domain::format::Format;
use crate::domain::regulation;
use crate::domain::source_stats::{SourceId, SourceProvenance, SourceSample};
use crate::domain::usage_stats::{
    AnalyzedRange, CoreUsage, MetaOverview, MetaSnapshot, PokemonUsage, SourceView, TeammateUsage,
    UsageEntry,
};
use crate::domain::{WeeklyTrends, WeeklyWindow};
use crate::error::AppError;
use crate::services::aggregation::records::RecordTally;
use crate::services::aggregation::{self, SourceEntry, SourceSnapshot};
use crate::services::date_window::{
    chunk_window, effective_range, month_overlaps_range, DateRange,
};
use crate::services::labmaus_regulation;
use crate::services::pokedex_service::PokedexService;
use crate::services::usage_aggregator::{self, invalid_entry_name, sanitize_entries};
use crate::storage::{CacheRepo, SettingsRepo};
use chrono::Utc;
use futures::stream::{self, StreamExt};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;

const LABMAUS_POKEPASTE_CONCURRENCY: usize = 16;
/// New pastes fetched per Meta load (~1 s each behind the host gate).
const PASTE_FETCH_BUDGET: usize = 12;
/// Window chunks fetched at once. Kept low: the chunks exist because the
/// upstream times out, so hammering it with all of them at once defeats the
/// point.
const LABMAUS_CHUNK_CONCURRENCY: usize = 4;

/// Map from `canonical_id` → `(primary, fallback, home)` sprite URLs, used
/// to inject pokedex-backed HOME fallbacks into otherwise-sync snapshot
/// builders. Missing entries trigger the heuristic sprite_resolver path.
pub(crate) type SpriteMap = HashMap<String, (String, Option<String>, Option<String>)>;

#[derive(Clone)]
pub struct MetaService {
    infovgc: InfovgcClient,
    labmaus: LabmausClient,
    champteams: ChampteamsClient,
    pokepaste: PokepasteClient,
    limitless: LimitlessClient,
    metavgc: MetaVgcClient,
    pokeos: PokeosClient,
    smogon: SmogonClient,
    pokedex: Arc<PokedexService>,
    cache: Arc<CacheRepo>,
    settings: Arc<SettingsRepo>,
}

/// Everything [`MetaService`] needs, grouped so adding a source does not keep
/// growing a positional argument list nobody can read at the call site.
pub struct MetaServiceDeps {
    pub infovgc: InfovgcClient,
    pub labmaus: LabmausClient,
    pub champteams: ChampteamsClient,
    pub pokepaste: PokepasteClient,
    pub limitless: LimitlessClient,
    pub metavgc: MetaVgcClient,
    pub pokeos: PokeosClient,
    pub smogon: SmogonClient,
    pub pokedex: Arc<PokedexService>,
    pub cache: Arc<CacheRepo>,
    pub settings: Arc<SettingsRepo>,
}

impl MetaService {
    pub fn new(deps: MetaServiceDeps) -> Self {
        Self {
            infovgc: deps.infovgc,
            labmaus: deps.labmaus,
            champteams: deps.champteams,
            pokepaste: deps.pokepaste,
            limitless: deps.limitless,
            metavgc: deps.metavgc,
            pokeos: deps.pokeos,
            smogon: deps.smogon,
            pokedex: deps.pokedex,
            cache: deps.cache,
            settings: deps.settings,
        }
    }

    /// Batch-resolve sprites for every unique species (and teammate)
    /// referenced in a Smogon chaos blob. Keys by `canonical_id` so the
    /// downstream sync builder can look them up cheaply.
    async fn resolve_smogon_sprites(&self, chaos: &ChaosStats) -> SpriteMap {
        let mut names: Vec<String> = Vec::new();
        for (species, entry) in chaos.data.iter() {
            names.push(species.clone());
            for teammate in entry.teammates.keys() {
                names.push(teammate.clone());
            }
        }
        names.sort();
        names.dedup();
        let mut out: SpriteMap = HashMap::with_capacity(names.len());
        for raw in names {
            let key = canonical_id(&raw);
            if key.is_empty() || out.contains_key(&key) {
                continue;
            }
            let urls = self.pokedex.sprite_urls_for(&raw).await;
            out.insert(key, urls);
        }
        out
    }

    /// Build a meta snapshot by merging every available source.
    ///
    /// `source` filters the merge to one provider. That is a filter, not a
    /// separate code path: a single source is the degenerate case of the merge
    /// and goes through exactly the same arithmetic, so there is no second
    /// implementation to drift.
    ///
    /// No individual source can fail the snapshot. Each one is fetched inside
    /// its own span and a failure drops that source from the merge and nothing
    /// else, which is the difference between "one upstream is down" and "the
    /// Dashboard is empty".
    pub async fn get_meta(
        &self,
        format: Format,
        tournament_count: Option<usize>,
        source: Option<SourceId>,
        requested_range: Option<DateRange>,
    ) -> Result<MetaSnapshot, AppError> {
        let count = tournament_count.unwrap_or(config::TOURNAMENTS_PER_SNAPSHOT);
        let range = effective_range(&format, requested_range);
        let (from_date, to_date) = range.strings();
        // The filter and the effective range are part of the key: without them,
        // selecting a season/date window would serve the cached full-regulation
        // snapshot and look like the selector did nothing.
        let cache_key = format!(
            "meta-snapshot-v17::{}::{}::{}::{from_date}::{to_date}",
            format.cache_id(),
            count,
            source.map(|s| s.as_str()).unwrap_or("all")
        );
        if let Some(bytes) = self.cache.get(&cache_key)? {
            if let Ok(snap) = serde_json::from_slice::<MetaSnapshot>(&bytes) {
                return Ok(snap);
            }
        }

        let wanted = |id: SourceId| source.is_none() || source == Some(id);
        // Sources are independent and each waits on its own hosts: run them
        // together. Sequentially a cold load summed ~90 s and the Android Meta
        // view never finished.
        async fn take(
            name: &'static str,
            enabled: bool,
            fetch: impl std::future::Future<Output = Result<Option<SourceSnapshot>, AppError>>,
        ) -> Option<SourceSnapshot> {
            if !enabled {
                return None;
            }
            let started = std::time::Instant::now();
            let result = fetch.await;
            tracing::debug!(
                source = name,
                elapsed_ms = started.elapsed().as_millis() as u64,
                "source fetched"
            );
            match result {
                Ok(Some(snapshot)) => Some(snapshot),
                Ok(None) => {
                    tracing::info!(source = name, "no data for format");
                    None
                }
                Err(e) => {
                    tracing::warn!(source = name, error = %e, "source failed, excluded from merge");
                    None
                }
            }
        }
        let (infovgc, labmaus, limitless, champteams, smogon) = tokio::join!(
            take(
                "infovgc",
                wanted(SourceId::Infovgc),
                self.infovgc_source(format.clone(), range)
            ),
            take(
                "labmaus",
                wanted(SourceId::Labmaus),
                self.labmaus_source(format.clone(), range, PASTE_FETCH_BUDGET)
            ),
            take(
                "limitless",
                wanted(SourceId::Limitless),
                self.limitless_source(format.clone(), count, range)
            ),
            take(
                "champteams",
                wanted(SourceId::Champteams),
                self.champteams_source(format.clone(), range)
            ),
            take(
                "smogon",
                wanted(SourceId::Smogon),
                self.smogon_source(format.clone(), range)
            ),
        );
        // Same order as before, so ties in the merge resolve identically.
        let snapshots: Vec<SourceSnapshot> = [infovgc, labmaus, limitless, champteams, smogon]
            .into_iter()
            .flatten()
            .collect();

        for s in &snapshots {
            tracing::info!(
                source = %s.provenance.source,
                teams = s.provenance.teams,
                tournaments = s.provenance.tournaments,
                declared = ?s.provenance.declared_regulation,
                current = s.provenance.matches_active_format,
                species = s.entries.len(),
                "source ok"
            );
        }

        // A source that is still describing another regulation must not move
        // the numbers for the current one. Keep it visible in provenance with
        // weight 0 so the UI can say "this is M-B, not M-C".
        let (current, stale): (Vec<_>, Vec<_>) = snapshots
            .into_iter()
            .partition(|s| s.provenance.matches_active_format);
        let mut final_snap = assemble(format.clone(), current);
        for mut s in stale {
            s.provenance.weight = 0.0;
            final_snap.sources.push(s.provenance);
        }
        sanitize_snapshot(&mut final_snap);

        tracing::info!(
            format = %format,
            filter = source.map(|s| s.as_str()).unwrap_or("all"),
            sources = final_snap.sources.len(),
            species = final_snap.pokemon.len(),
            teams = final_snap.teams_analyzed,
            "meta snapshot"
        );

        // Never cache an empty snapshot: a transient upstream failure would
        // otherwise stick for the full TTL and keep showing "no data" long
        // after the source recovered.
        if !final_snap.pokemon.is_empty() {
            let bytes = serde_json::to_vec(&final_snap)?;
            self.cache
                .put(&cache_key, &bytes, config::TTL_META_SNAPSHOT)?;
        }
        Ok(final_snap)
    }

    /// One call for the Meta page: the merged snapshot plus each source's own,
    /// unmerged view (including its cores) and the real analyzed dates.
    ///
    /// MetaVGC and Pokéos never enter the merged numbers. infovgc, Limitless,
    /// Labmaus, Champteams and Smogon are the merge population; the rest are
    /// shown side by side with their own sample and regulation.
    /// One source's own, unmerged view for the Meta page.
    async fn source_view(
        &self,
        id: SourceId,
        format: Format,
        count: usize,
        range: DateRange,
    ) -> Option<SourceView> {
        match id {
            SourceId::Infovgc => {
                if let Ok(Some(snap)) = self.infovgc_source(format.clone(), range).await {
                    let merged = aggregation::merge(vec![snap.clone()]);
                    let mut view = SourceView {
                        provenance: snap.provenance.clone(),
                        usage: merged.pokemon,
                        cores: Vec::new(),
                    };
                    for size in [2u8, 3, 4] {
                        if let Ok(cores) = self.infovgc.cores(size, false).await {
                            view.cores.extend(cores.into_iter().map(|c| CoreUsage {
                                members: c.members,
                                teams: c.teams,
                                usage_percent: c.usage_percent,
                                win_rate: Some(c.win_rate),
                                top8: Some(c.top8),
                                score: None,
                            }));
                        }
                    }
                    view.cores.sort_by(|a, b| {
                        b.usage_percent
                            .partial_cmp(&a.usage_percent)
                            .unwrap_or(std::cmp::Ordering::Equal)
                    });
                    return Some(view);
                }
            }
            SourceId::Labmaus => {
                // The merged snapshot above already spent this load's
                // paste budget; the per-source view reads cached pastes only.
                if let Ok(Some(snap)) = self.labmaus_source(format.clone(), range, 0).await {
                    let merged = aggregation::merge(vec![snap.clone()]);
                    return Some(SourceView {
                        provenance: snap.provenance,
                        usage: merged.pokemon,
                        cores: Vec::new(),
                    });
                }
            }
            SourceId::Limitless => {
                if let Ok(Some(snap)) = self.limitless_source(format.clone(), count, range).await {
                    let merged = aggregation::merge(vec![snap.clone()]);
                    return Some(SourceView {
                        provenance: snap.provenance,
                        usage: merged.pokemon,
                        cores: Vec::new(),
                    });
                }
            }
            SourceId::Champteams => {
                if let Ok(Some(snap)) = self.champteams_source(format.clone(), range).await {
                    let merged = aggregation::merge(vec![snap.clone()]);
                    return Some(SourceView {
                        provenance: snap.provenance,
                        usage: merged.pokemon,
                        cores: Vec::new(),
                    });
                }
            }
            SourceId::Smogon => {
                if let Ok(Some(snap)) = self.smogon_source(format.clone(), range).await {
                    let merged = aggregation::merge(vec![snap.clone()]);
                    return Some(SourceView {
                        provenance: snap.provenance,
                        usage: merged.pokemon,
                        cores: Vec::new(),
                    });
                }
            }
            SourceId::Metavgc => {
                let mut cores = Vec::new();
                let mut declared = None;
                let mut warnings = Vec::new();
                for size in [3u8, 4, 5, 6] {
                    match self.metavgc.cores(size, false).await {
                        Ok(page) => {
                            if declared.is_none() {
                                declared = page.regulation;
                            }
                            cores.extend(page.cores.into_iter().map(|c| CoreUsage {
                                members: c.members,
                                teams: 0,
                                usage_percent: c.usage_percent,
                                win_rate: c.win_rate,
                                top8: None,
                                score: c.score,
                            }));
                        }
                        Err(e) => {
                            warnings.push(format!("cores size {size}: {e}"));
                        }
                    }
                }
                if !cores.is_empty() {
                    cores.sort_by(|a, b| {
                        b.usage_percent
                            .partial_cmp(&a.usage_percent)
                            .unwrap_or(std::cmp::Ordering::Equal)
                    });
                    return Some(SourceView {
                        provenance: SourceProvenance {
                            source: SourceId::Metavgc,
                            declared_regulation: declared,
                            matches_active_format: false,
                            teams: 0,
                            tournaments: 0,
                            from_date: None,
                            to_date: None,
                            weight: 0.0,
                            fetched_at: Some(Utc::now().to_rfc3339()),
                            sample: None,
                            warnings,
                            available: true,
                            role: Some(SourceId::Metavgc.role().as_str().to_string()),
                        },
                        usage: Vec::new(),
                        cores,
                    });
                }
            }
            SourceId::Pokeos => {
                // Ranked archive: shown only when its published season is
                // the active one. No usage percentages are derived.
                let published = self.pokeos.latest_season(false).await.unwrap_or(None);
                let active = regulation::active_season_name(format.as_str());
                let visible = match active.as_deref() {
                    Some(active) => PokeosClient::visible_for(published.as_deref(), active),
                    None => false,
                };
                if visible {
                    return Some(SourceView {
                        provenance: SourceProvenance {
                            source: SourceId::Pokeos,
                            declared_regulation: published,
                            matches_active_format: true,
                            teams: 0,
                            tournaments: 0,
                            from_date: None,
                            to_date: None,
                            weight: 0.0,
                            fetched_at: Some(Utc::now().to_rfc3339()),
                            sample: None,
                            warnings: Vec::new(),
                            available: true,
                            role: Some(SourceId::Pokeos.role().as_str().to_string()),
                        },
                        usage: Vec::new(),
                        cores: Vec::new(),
                    });
                }
            }
        }
        None
    }

    /// Week-over-week movers for the regulation, every source merged. Each
    /// week is an ordinary cached snapshot for that date range, so the second
    /// call is free and a failing week only becomes a gap.
    pub async fn weekly_trends(
        &self,
        format: Format,
        weeks: usize,
    ) -> Result<WeeklyTrends, AppError> {
        use crate::services::aggregation::trends::{weekly_movers, WeekUsage, MIN_TEAMS_PER_WEEK};
        let range = crate::services::date_window::effective_range(&format, None);
        let mut usage = Vec::new();
        for window in crate::services::date_window::weekly_windows(range, weeks) {
            let (from, to) = window.strings();
            let snapshot = self
                .get_meta(format.clone(), None, None, Some(window))
                .await;
            let (teams, map) = match snapshot {
                Ok(snap) => (
                    snap.teams_analyzed,
                    snap.pokemon
                        .into_iter()
                        .map(|p| (p.species, p.usage_percent))
                        .collect(),
                ),
                Err(error) => {
                    tracing::warn!(%from, %to, %error, "weekly meta failed, left as a gap");
                    (0, Default::default())
                }
            };
            usage.push(WeekUsage {
                window: WeeklyWindow {
                    from,
                    to,
                    teams,
                    insufficient: teams < MIN_TEAMS_PER_WEEK,
                },
                usage: map,
            });
        }
        let (rising, falling) = weekly_movers(&usage, 8);
        Ok(WeeklyTrends {
            weeks: usage.into_iter().map(|week| week.window).collect(),
            rising,
            falling,
        })
    }

    pub async fn overview(
        &self,
        format: Format,
        tournament_count: Option<usize>,
        source: Option<SourceId>,
        requested_range: Option<DateRange>,
    ) -> Result<MetaOverview, AppError> {
        let count = tournament_count.unwrap_or(config::TOURNAMENTS_PER_SNAPSHOT);
        let range = effective_range(&format, requested_range);
        let (from_date, to_date) = range.strings();
        let cache_key = format!(
            "meta-overview-v2::{}::{}::{}::{from_date}::{to_date}",
            format.cache_id(),
            count,
            source.map(|s| s.as_str()).unwrap_or("all")
        );
        if let Some(bytes) = self.cache.get(&cache_key)? {
            if let Ok(overview) = serde_json::from_slice::<MetaOverview>(&bytes) {
                return Ok(overview);
            }
        }

        let snapshot = self
            .get_meta(format.clone(), Some(count), source, Some(range))
            .await?;
        let wanted = |id: SourceId| source.is_none() || source == Some(id);
        // Each view waits on its own sources; build them together.
        let ids: Vec<SourceId> = SourceId::all()
            .into_iter()
            .filter(|id| wanted(*id))
            .collect();
        let mut views: Vec<SourceView> = futures::future::join_all(
            ids.into_iter()
                .map(|id| self.source_view(id, format.clone(), count, range)),
        )
        .await
        .into_iter()
        .flatten()
        .collect();

        // A per-source view is that source's whole result: its own weight is
        // 100% of it. The merge weight stays untouched in the snapshot.
        for view in &mut views {
            if view.provenance.matches_active_format && !view.usage.is_empty() {
                view.provenance.weight = 1.0;
            }
        }
        let analyzed = match (snapshot.from_date.as_ref(), snapshot.to_date.as_ref()) {
            (Some(from), Some(to)) => Some(AnalyzedRange {
                from: from.clone(),
                to: to.clone(),
            }),
            _ => None,
        };
        let overview = MetaOverview {
            generated_at: Utc::now(),
            snapshot,
            sources: views,
            analyzed,
        };
        if !overview.snapshot.pokemon.is_empty() {
            let bytes = serde_json::to_vec(&overview)?;
            self.cache
                .put(&cache_key, &bytes, config::TTL_META_SNAPSHOT)?;
        }
        Ok(overview)
    }

    /// infovgc: usage table, win rate, adjusted win rate and Top 8 index.
    async fn infovgc_source(
        &self,
        format: Format,
        range: DateRange,
    ) -> Result<Option<SourceSnapshot>, AppError> {
        let (summary, rows) = self.infovgc.meta(false).await?;
        let declared = summary.regulation.clone();
        let matches = declared
            .as_deref()
            .map(|code| format.code().eq_ignore_ascii_case(code))
            .unwrap_or(false);
        if !matches {
            tracing::info!(
                source = "infovgc",
                declared = ?declared,
                wanted = %format.code(),
                "infovgc is describing another regulation; kept as stale evidence"
            );
        }
        // The date window is informational for this source: infovgc exposes
        // its own range, and a window mismatch is not a rejection because the
        // regulation chip above is the authoritative check.
        let _ = range;

        let mut entries = Vec::with_capacity(rows.len());
        for row in rows {
            let canonical = canonical_display_name(&row.species);
            let urls = self.pokedex.sprite_urls_for(&canonical).await;
            entries.push(SourceEntry {
                key: canonical_id(&canonical),
                display: canonical.clone(),
                canonical,
                usage_percent: row.usage_percent,
                count: row.teams,
                // Each team contributes one set of the species; per-species
                // item/move lists are not published on this page.
                sets: row.teams,
                win_rate: Some(row.win_rate),
                // infovgc publishes an adjusted rate but not a game count;
                // the merge treats the rate as a plain weighted mean.
                games: 0,
                top_cut_rate: None,
                top_items: Vec::new(),
                top_moves: Vec::new(),
                top_abilities: Vec::new(),
                top_tera: Vec::new(),
                top_natures: Vec::new(),
                top_teammates: Vec::new(),
                common_movesets: Vec::new(),
                sprite_url: urls.0,
                sprite_fallback_url: urls.1,
                home_sprite_url: urls.2,
            });
        }
        if entries.is_empty() {
            return Ok(None);
        }

        let provenance = SourceProvenance {
            source: SourceId::Infovgc,
            declared_regulation: declared,
            matches_active_format: matches,
            teams: summary.teams,
            tournaments: summary.tournaments,
            from_date: summary.from_date,
            to_date: summary.to_date,
            weight: 0.0,
            fetched_at: Some(Utc::now().to_rfc3339()),
            sample: Some(SourceSample {
                tournaments: Some(summary.tournaments),
                teams: Some(summary.teams),
                games: Some(summary.games),
                battles: None,
                players: None,
            }),
            warnings: Vec::new(),
            available: true,
            role: Some(SourceId::Infovgc.role().as_str().to_string()),
        };
        Ok(Some(SourceSnapshot {
            provenance,
            entries,
            top_items: Vec::new(),
            top_moves: Vec::new(),
            top_abilities: Vec::new(),
            top_tera: Vec::new(),
        }))
    }
}

/// Turn merged sources into the snapshot the frontend consumes.
///
/// `teams_analyzed` sums only sources that publish real tournament teams
/// (Labmaus, Limitless, Champteams). Smogon is ladder data: it can inform
/// percentages but never counts as teams nor becomes the primary source.
fn assemble(format: Format, snapshots: Vec<SourceSnapshot>) -> MetaSnapshot {
    if snapshots.is_empty() {
        tracing::warn!(format = %format, "meta snapshot empty: no source produced data");
        return MetaSnapshot::empty(format);
    }

    // Totals describe the union of what was actually read, so the UI can
    // say how much evidence is behind the numbers.
    let tournaments_used = snapshots
        .iter()
        .map(|s| s.provenance.tournaments)
        .max()
        .unwrap_or(0);
    let is_team_source = |s: &SourceSnapshot| {
        matches!(
            s.provenance.source,
            SourceId::Infovgc | SourceId::Labmaus | SourceId::Limitless | SourceId::Champteams
        )
    };
    // infovgc is the primary tournament population. When it answered, its
    // sample is the headline count: summing it with Labmaus/Limitless would
    // double-count the same tournaments and inflate `teams_analyzed`.
    let infovgc_teams = snapshots
        .iter()
        .find(|s| s.provenance.source == SourceId::Infovgc)
        .map(|s| s.provenance.teams)
        .filter(|teams| *teams > 0);
    let teams_analyzed: u32 = infovgc_teams.unwrap_or_else(|| {
        snapshots
            .iter()
            .filter(|s| is_team_source(s))
            .map(|s| s.provenance.teams)
            .sum()
    });
    let primary_source = snapshots
        .iter()
        .find(|s| s.provenance.source == SourceId::Infovgc && s.provenance.teams > 0)
        .map(|s| s.provenance.source)
        .or_else(|| {
            snapshots
                .iter()
                .filter(|s| is_team_source(s) && s.provenance.teams > 0)
                .max_by(|a, b| {
                    a.provenance.teams.cmp(&b.provenance.teams).then_with(|| {
                        a.provenance
                            .source
                            .trust()
                            .partial_cmp(&b.provenance.source.trust())
                            .unwrap_or(std::cmp::Ordering::Equal)
                    })
                })
                .map(|s| s.provenance.source)
        });
    // The header describes the REAL data: min/max of the dates each source
    // actually reported, clamped to today UTC. The query window (`range` in
    // `get_meta`) is never shown as a data date — a season ending in the
    // future must not advertise data that does not exist yet.
    let today = Utc::now().date_naive();
    let parse_day =
        |s: &String| crate::domain::regulation::parse_instant(s).map(|d| d.date_naive());
    let mut from = snapshots
        .iter()
        .filter_map(|s| s.provenance.from_date.as_ref().and_then(parse_day))
        .min()
        .map(|d| d.min(today));
    let mut to = snapshots
        .iter()
        .filter_map(|s| s.provenance.to_date.as_ref().and_then(parse_day))
        .max()
        .map(|d| d.min(today));
    if let (Some(f), Some(t)) = (from, to) {
        if f > t {
            // Only one side reported dates and it was clamped: keep the
            // range coherent instead of inverted.
            from = Some(t);
            to = Some(t);
        }
    }
    let from_date = from.map(|d| d.format("%Y-%m-%d").to_string());
    let to_date = to.map(|d| d.format("%Y-%m-%d").to_string());
    let label = snapshots
        .iter()
        .map(|s| s.provenance.source.as_str())
        .collect::<Vec<_>>()
        .join(" + ");

    let merged = aggregation::merge(snapshots);

    MetaSnapshot {
        format,
        generated_at: Utc::now(),
        source: label,
        tournaments_used,
        teams_analyzed,
        primary_source,
        pokemon: merged.pokemon,
        top_items: merged.top_items,
        top_moves: merged.top_moves,
        top_abilities: merged.top_abilities,
        top_tera: merged.top_tera,
        from_date,
        to_date,
        sources: merged.sources,
    }
}

/// Final safety net over the whole snapshot: invalid keys out, every
/// percentage inside [0, 100], one aggregated warning instead of per-entry
/// noise. The denominators are fixed upstream; this only catches residue.
fn sanitize_snapshot(snap: &mut MetaSnapshot) {
    fn audit(list: &[UsageEntry]) -> usize {
        list.iter()
            .filter(|e| {
                invalid_entry_name(&e.name)
                    || !e.usage_percent.is_finite()
                    || !(0.0..=100.0).contains(&e.usage_percent)
            })
            .count()
    }
    fn clamp_rate(v: &mut f32, corrections: &mut usize) {
        if !v.is_finite() {
            *v = 0.0;
            *corrections += 1;
        } else if !(0.0..=100.0).contains(v) {
            *v = v.clamp(0.0, 100.0);
            *corrections += 1;
        }
    }
    let mut corrections = 0usize;
    corrections += audit(&snap.top_items)
        + audit(&snap.top_moves)
        + audit(&snap.top_abilities)
        + audit(&snap.top_tera);
    let n = snap.top_items.len();
    sanitize_entries(&mut snap.top_items, n);
    let n = snap.top_moves.len();
    sanitize_entries(&mut snap.top_moves, n);
    let n = snap.top_abilities.len();
    sanitize_entries(&mut snap.top_abilities, n);
    let n = snap.top_tera.len();
    sanitize_entries(&mut snap.top_tera, n);

    for p in &mut snap.pokemon {
        corrections += audit(&p.top_items)
            + audit(&p.top_moves)
            + audit(&p.top_abilities)
            + audit(&p.top_tera)
            + audit(&p.top_natures);
        let n = p.top_items.len();
        sanitize_entries(&mut p.top_items, n);
        let n = p.top_moves.len();
        sanitize_entries(&mut p.top_moves, n);
        let n = p.top_abilities.len();
        sanitize_entries(&mut p.top_abilities, n);
        let n = p.top_tera.len();
        sanitize_entries(&mut p.top_tera, n);
        let n = p.top_natures.len();
        sanitize_entries(&mut p.top_natures, n);
        for t in &mut p.top_teammates {
            clamp_rate(&mut t.usage_percent, &mut corrections);
        }
        for m in &mut p.common_movesets {
            clamp_rate(&mut m.usage_percent, &mut corrections);
        }
        clamp_rate(&mut p.usage_percent, &mut corrections);
        if let Some(wr) = &mut p.win_rate {
            clamp_rate(wr, &mut corrections);
        }
        if let Some(tc) = &mut p.top_cut_rate {
            clamp_rate(tc, &mut corrections);
        }
    }
    if corrections > 0 {
        tracing::warn!(
            corrections,
            "meta snapshot sanitized: invalid keys or out-of-range percentages corrected"
        );
    }
}

impl MetaService {
    /// Labmaus: real tournament teams, and the only source that carries match
    /// records, so it is where our own win rate comes from.
    ///
    /// The window is chunked because labmaus 503s on any span wider than about
    /// three weeks, and a regulation runs for months. Chunks are fetched
    /// concurrently and de-duplicated by team URL, since the same paste can
    /// appear in more than one tournament listing.
    async fn labmaus_source(
        &self,
        format: Format,
        range: DateRange,
        paste_budget: usize,
    ) -> Result<Option<SourceSnapshot>, AppError> {
        let Some(regulation) = format.default_labmaus_name() else {
            return Ok(None);
        };
        let chunks = chunk_window(range.from, range.to);
        if chunks.is_empty() {
            return Ok(None);
        }

        // One dated-tournament listing for the whole window: asking per chunk
        // doubled the requests to Labmaus without adding information.
        let (window_from, window_to) = (
            chunks.first().expect("non-empty chunks").0.clone(),
            chunks.last().expect("non-empty chunks").1.clone(),
        );
        let listing: Vec<LabmausTournament> = match self
            .labmaus
            .get_completed_tournaments(&window_from, &window_to)
            .await
        {
            Ok(list) => list,
            Err(e) => {
                tracing::warn!(
                    source = "labmaus",
                    error = %e,
                    "tournament date listing failed, dates fall back to chunk bounds"
                );
                Vec::new()
            }
        };
        let code = format.code();
        let plan = labmaus_regulation::plan(&listing, &regulation, &code);
        if plan.by_name {
            tracing::info!(source = "labmaus", %regulation, labels = ?plan.labels, "own label not published yet, matching tournaments by name");
        }
        let tournament_list: Vec<LabmausTournament> = listing
            .into_iter()
            .filter(|t| labmaus_regulation::tournament_belongs(t, &plan, &code))
            .collect();

        let fetches: Vec<_> = chunks
            .iter()
            .map(|(from, to)| {
                let labmaus = self.labmaus.clone();
                let (from, to) = (from.clone(), to.clone());
                let (plan, code) = (plan.clone(), code.clone());
                async move {
                    match labmaus_regulation::discover_teams(&labmaus, &from, &to, &plan, &code)
                        .await
                    {
                        Ok(teams) => teams,
                        Err(e) => {
                            // One chunk failing must not lose the others: a
                            // partial window beats no meta at all.
                            tracing::warn!(
                                source = "labmaus",
                                from = %from,
                                to = %to,
                                error = %e,
                                "window chunk failed, continuing with the rest"
                            );
                            Vec::new()
                        }
                    }
                }
            })
            .collect();

        let chunked: Vec<Vec<LabmausDiscoverTeam>> = stream::iter(fetches)
            .buffer_unordered(LABMAUS_CHUNK_CONCURRENCY)
            .collect()
            .await;

        let mut seen_urls: HashSet<String> = HashSet::new();
        let mut teams: Vec<LabmausDiscoverTeam> = Vec::new();
        for batch in chunked {
            for team in batch {
                if seen_urls.insert(team.team_url.clone()) {
                    teams.push(team);
                }
            }
        }
        if teams.is_empty() {
            return Ok(None);
        }

        if let Ok(catalog) = self.labmaus.get_all_vgc_pokemon("en").await {
            fill_species_from_catalog(&mut teams, &catalog);
        }
        let resolved = resolve_pokepastes(&self.pokepaste, &teams, paste_budget).await;
        let records = tally_records(&teams, &resolved);
        let standings = standings_from_labmaus(&teams, &resolved);
        let snap = usage_aggregator::aggregate(format.clone(), vec![standings]);

        let tournaments = teams
            .iter()
            .filter_map(|t| t.tournament_name.as_deref())
            .filter(|s| !s.is_empty())
            .collect::<HashSet<_>>()
            .len() as u32;

        let (data_from, data_to) = labmaus_provenance_dates(
            &teams,
            &tournament_list,
            &chunks.first().expect("non-empty chunks").0,
            &chunks.last().expect("non-empty chunks").1,
        );

        let provenance = SourceProvenance {
            source: SourceId::Labmaus,
            // Labmaus is queried by regulation label (or, before labmaus
            // publishes a new label, by tournaments that name the set), so
            // whatever came back is the regulation that was asked for.
            declared_regulation: Some(regulation.to_string()),
            matches_active_format: true,
            teams: teams.len() as u32,
            tournaments,
            from_date: data_from,
            to_date: data_to,
            weight: 0.0,
            fetched_at: Some(Utc::now().to_rfc3339()),
            sample: Some(SourceSample {
                tournaments: Some(tournaments),
                teams: Some(teams.len() as u32),
                games: None,
                battles: None,
                players: None,
            }),
            warnings: Vec::new(),
            available: true,
            role: Some(SourceId::Labmaus.role().as_str().to_string()),
        };
        Ok(Some(aggregation::from_meta_snapshot(
            snap, provenance, &records,
        )))
    }

    /// Limitless: tournament standings with inline decklists.
    async fn limitless_source(
        &self,
        format: Format,
        count: usize,
        range: DateRange,
    ) -> Result<Option<SourceSnapshot>, AppError> {
        if format.limitless_code().is_none() {
            return Ok(None);
        }
        let tournaments = self
            .limitless
            .list_tournaments_in_range(format.clone(), Some((range.from, range.to)), count)
            .await
            .unwrap_or_default();
        if tournaments.is_empty() {
            return Ok(None);
        }

        let mut all_standings = Vec::new();
        for t in &tournaments {
            match self.limitless.get_standings(&t.id).await {
                Ok(s) => all_standings.push(s),
                Err(e) => {
                    tracing::warn!(tournament = %t.id, error = %e, "standings fetch failed")
                }
            }
        }
        let teams: u32 = all_standings.iter().map(|s| s.len() as u32).sum();
        if teams == 0 {
            return Ok(None);
        }

        let mut dates: Vec<String> = tournaments.iter().filter_map(|t| t.date.clone()).collect();
        dates.sort();
        let snap = usage_aggregator::aggregate(format.clone(), all_standings);

        let provenance = SourceProvenance {
            source: SourceId::Limitless,
            declared_regulation: format.limitless_code(),
            // The client already filters the tournament list to this
            // regulation own date window before it gets here.
            matches_active_format: true,
            teams,
            tournaments: tournaments.len() as u32,
            from_date: dates.first().cloned(),
            to_date: dates.last().cloned(),
            weight: 0.0,
            fetched_at: Some(Utc::now().to_rfc3339()),
            sample: Some(SourceSample {
                tournaments: Some(tournaments.len() as u32),
                teams: Some(teams),
                games: None,
                battles: None,
                players: None,
            }),
            warnings: Vec::new(),
            available: true,
            role: Some(SourceId::Limitless.role().as_str().to_string()),
        };
        Ok(Some(aggregation::from_meta_snapshot(
            snap,
            provenance,
            &HashMap::new(),
        )))
    }

    /// Champteams: a derived aggregate that publishes a win rate of its own.
    ///
    /// It ignores the format parameter and may be serving a previous
    /// regulation, so provenance is read back from the payload and the merge
    /// weights it accordingly. Never assume the request decided it.
    async fn champteams_source(
        &self,
        format: Format,
        range: DateRange,
    ) -> Result<Option<SourceSnapshot>, AppError> {
        let list = self.champteams.get_tier_list().await?;
        if list.total_pokemon() == 0 {
            return Ok(None);
        }
        // A payload describing a period outside the query window must not
        // contaminate it. Without a declared range it cannot be judged and
        // is kept (the regulation check below still down-weights it).
        if !champteams_in_window(list.data_range.as_ref(), range) {
            tracing::info!(
                source = "champteams",
                earliest = ?list.data_range.as_ref().and_then(|r| r.earliest.as_deref()),
                latest = ?list.data_range.as_ref().and_then(|r| r.latest.as_deref()),
                "payload outside the query window, source discarded"
            );
            return Ok(None);
        }

        let declared = list.declared_regulation();
        let matches = declared
            .as_deref()
            .map(|d| format.code() == d)
            .unwrap_or(false);
        let range = list.data_range.clone();

        let mut entries = Vec::new();
        for tier in &list.tiers {
            for mon in &tier.pokemon {
                let urls = self.pokedex.sprite_urls_for(&mon.name).await;
                entries.push(SourceEntry {
                    key: canonical_id(&mon.name),
                    display: mon.name.clone(),
                    canonical: canonical_display_name(&mon.name),
                    usage_percent: mon.tournament_usage.unwrap_or(0.0),
                    count: 0,
                    sets: 0,
                    win_rate: mon.win_rate,
                    // It reports a rate but not how many games back it, so it
                    // earns no shrinkage credit of its own; the merge still
                    // weights it by the source overall sample size.
                    games: 0,
                    top_cut_rate: None,
                    top_items: named_percents(&mon.items),
                    top_moves: named_percents(&mon.moves),
                    top_abilities: named_percents(&mon.usage_abilities),
                    top_tera: Vec::new(),
                    top_natures: Vec::new(),
                    top_teammates: Vec::new(),
                    common_movesets: Vec::new(),
                    sprite_url: urls.0,
                    sprite_fallback_url: urls.1,
                    home_sprite_url: urls.2,
                });
            }
        }

        let provenance = SourceProvenance {
            source: SourceId::Champteams,
            declared_regulation: declared,
            matches_active_format: matches,
            teams: range.as_ref().map(|r| r.team_count).unwrap_or(0),
            tournaments: range.as_ref().map(|r| r.tournament_count).unwrap_or(0),
            from_date: range.as_ref().and_then(|r| r.earliest.clone()),
            to_date: range.as_ref().and_then(|r| r.latest.clone()),
            weight: 0.0,
            fetched_at: Some(Utc::now().to_rfc3339()),
            sample: Some(SourceSample {
                tournaments: range.as_ref().map(|r| r.tournament_count),
                teams: range.as_ref().map(|r| r.team_count),
                games: None,
                battles: None,
                players: None,
            }),
            warnings: Vec::new(),
            available: true,
            role: Some(SourceId::Champteams.role().as_str().to_string()),
        };
        Ok(Some(SourceSnapshot {
            provenance,
            entries,
            top_items: Vec::new(),
            top_moves: Vec::new(),
            top_abilities: Vec::new(),
            top_tera: Vec::new(),
        }))
    }

    /// Smogon: ladder data, not tournament data. Lowest trust of the four.
    async fn smogon_source(
        &self,
        format: Format,
        range: DateRange,
    ) -> Result<Option<SourceSnapshot>, AppError> {
        let Some((slug, chaos, (year, month))) = self
            .smogon
            .fetch_chaos_for_format(format.clone(), &self.settings)
            .await?
        else {
            return Ok(None);
        };
        // The chosen month must overlap the query window; a ladder snapshot
        // from another period describes a different meta.
        if !month_overlaps_range(year, month, range) {
            tracing::info!(
                source = "smogon",
                year,
                month,
                "ladder month outside the query window, source discarded"
            );
            return Ok(None);
        }
        let sprites = self.resolve_smogon_sprites(&chaos).await;
        let snap = snapshot_from_smogon(format, chaos, &slug, &sprites);
        if snap.pokemon.is_empty() {
            return Ok(None);
        }

        let provenance = SourceProvenance {
            source: SourceId::Smogon,
            declared_regulation: Some(slug),
            // The slug encodes the regulation, so a hit is by construction the
            // right one and a miss returns None above rather than wrong data.
            matches_active_format: true,
            // Ladder data is not tournament teams: it must never inflate the
            // team count nor become the primary team source.
            teams: 0,
            tournaments: 0,
            from_date: None,
            to_date: None,
            weight: 0.0,
            fetched_at: Some(Utc::now().to_rfc3339()),
            sample: None,
            warnings: Vec::new(),
            available: true,
            role: Some(SourceId::Smogon.role().as_str().to_string()),
        };
        Ok(Some(aggregation::from_meta_snapshot(
            snap,
            provenance,
            &HashMap::new(),
        )))
    }
}

/// Labmaus ids arrive as JSON numbers in one endpoint and strings in the
/// other; normalize both to the same string key before matching.
fn normalize_tournament_id(id: &serde_json::Value) -> Option<String> {
    match id {
        serde_json::Value::Number(n) => Some(n.to_string()),
        serde_json::Value::String(s) if !s.trim().is_empty() => Some(s.trim().to_string()),
        _ => None,
    }
}

/// Lowercase, accent-free, whitespace-collapsed tournament name used as the
/// fallback identity when ids do not match across endpoints.
fn normalize_tournament_name(name: &str) -> String {
    fn fold(c: char) -> char {
        match c {
            'á' | 'à' | 'â' | 'ä' | 'ã' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'ö' | 'õ' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ñ' => 'n',
            'ç' => 'c',
            other => other,
        }
    }
    let mut out = String::new();
    let mut pending_space = false;
    for c in name.chars().flat_map(char::to_lowercase) {
        let c = fold(c);
        if c.is_whitespace() {
            pending_space = !out.is_empty();
        } else {
            if pending_space {
                out.push(' ');
                pending_space = false;
            }
            out.push(c);
        }
    }
    out
}

/// Real data dates for the labmaus contribution: min/max of the dates of the
/// tournaments the returned teams actually belong to. Falls back to the chunk
/// bounds (the query window) with a single warning when nothing matches.
fn labmaus_provenance_dates(
    teams: &[LabmausDiscoverTeam],
    tournaments: &[LabmausTournament],
    chunk_from: &str,
    chunk_to: &str,
) -> (Option<String>, Option<String>) {
    let mut by_id: HashMap<String, String> = HashMap::new();
    let mut by_name: HashMap<String, String> = HashMap::new();
    for t in tournaments {
        let Some(date) = crate::domain::regulation::parse_instant(&t.date)
            .map(|d| d.date_naive().format("%Y-%m-%d").to_string())
        else {
            continue;
        };
        if let Some(id) = normalize_tournament_id(&t.id) {
            by_id.entry(id).or_insert_with(|| date.clone());
        }
        let name = normalize_tournament_name(&t.name);
        if !name.is_empty() {
            by_name.entry(name).or_insert(date);
        }
    }
    let mut dates: Vec<&String> = Vec::new();
    for team in teams {
        let by_team_id = team
            .tournament_id
            .as_ref()
            .and_then(normalize_tournament_id)
            .and_then(|id| by_id.get(&id));
        let date = by_team_id.or_else(|| {
            team.tournament_name
                .as_deref()
                .map(normalize_tournament_name)
                .and_then(|name| by_name.get(&name))
        });
        if let Some(d) = date {
            dates.push(d);
        }
    }
    if dates.is_empty() {
        tracing::warn!(
            source = "labmaus",
            teams = teams.len(),
            "no tournament date matched any team; falling back to chunk bounds"
        );
        return (Some(chunk_from.to_string()), Some(chunk_to.to_string()));
    }
    (
        dates.iter().min().map(|d| (*d).clone()),
        dates.iter().max().map(|d| (*d).clone()),
    )
}

/// Whether a champteams payload overlaps the query window. A payload without
/// a declared range cannot be judged, so it is kept.
fn champteams_in_window(
    data_range: Option<&crate::adapters::champteams_client::ChampteamsDataRange>,
    range: DateRange,
) -> bool {
    let Some(dr) = data_range else {
        return true;
    };
    let parse = |s: &str| crate::domain::regulation::parse_instant(s).map(|d| d.date_naive());
    if let Some(earliest) = dr.earliest.as_deref().and_then(parse) {
        if earliest > range.to {
            return false;
        }
    }
    if let Some(latest) = dr.latest.as_deref().and_then(parse) {
        if latest < range.from {
            return false;
        }
    }
    true
}

/// Per-species win/loss tally from the labmaus team records.
///
/// A team contributes its record to every species on it: the record belongs to
/// the team, and attributing it to each member is the standard way usage stats
/// turn team results into per-species rates.
pub(crate) fn tally_records(
    teams: &[LabmausDiscoverTeam],
    resolved: &[Vec<ShowdownEntry>],
) -> HashMap<String, RecordTally> {
    let mut out: HashMap<String, RecordTally> = HashMap::new();
    for (idx, team) in teams.iter().enumerate() {
        let Some(entries) = resolved.get(idx) else {
            continue;
        };
        // One species can appear twice on a paste through form variants; the
        // record must still count once for it.
        let mut seen: HashSet<String> = HashSet::new();
        for entry in entries {
            let key = canonical_id(&entry.species);
            if key.is_empty() || !seen.insert(key.clone()) {
                continue;
            }
            out.entry(key)
                .or_default()
                .add_team(team.record.as_deref(), team.placement);
        }
    }
    out
}

/// Map a champteams name/percent list onto the shared usage shape.
fn named_percents(
    src: &[crate::adapters::champteams_client::ChampteamsNamedPercent],
) -> Vec<UsageEntry> {
    src.iter()
        .map(|e| UsageEntry {
            name: e.name.clone(),
            usage_percent: e.percent,
            count: 0,
        })
        .collect()
}

pub(crate) async fn resolve_pokepastes(
    client: &PokepasteClient,
    teams: &[LabmausDiscoverTeam],
    budget: usize,
) -> Vec<Vec<ShowdownEntry>> {
    // Every cached paste is free. New ones go through the pokepast.es host
    // gate one at a time, so only a budget is fetched per load, best
    // placements first: 1,100 cold M-D teams took ~5 minutes and the Android
    // Meta view never finished loading. Teams left out still count by species
    // (see `fill_species_from_catalog`) and their pastes arrive in later loads.
    let mut resolved: Vec<Vec<ShowdownEntry>> = teams
        .iter()
        .map(|team| client.cached_team(&team.team_url).unwrap_or_default())
        .collect();
    let mut pending: Vec<usize> = (0..teams.len())
        .filter(|&i| resolved[i].is_empty())
        .collect();
    pending.sort_by_key(|&i| teams[i].placement.unwrap_or(u32::MAX));
    pending.truncate(budget);
    let fetches: Vec<_> = pending
        .into_iter()
        .map(|index| {
            let client = client.clone();
            let url = teams[index].team_url.clone();
            async move {
                match client.get_team(&url).await {
                    Ok(paste) => (index, paste),
                    Err(e) => {
                        tracing::debug!(url = %url, error = ?e, "pokepaste fetch failed");
                        (index, Vec::new())
                    }
                }
            }
        })
        .collect();
    let fetched: Vec<(usize, Vec<ShowdownEntry>)> = stream::iter(fetches)
        .buffer_unordered(LABMAUS_POKEPASTE_CONCURRENCY)
        .collect()
        .await;
    for (index, paste) in fetched {
        resolved[index] = paste;
    }
    resolved
}

/// Labmaus ships `pokemon_names` empty and only dex ids in `team`. Teams whose
/// paste is not resolved yet get their species from the id → name catalog,
/// so they still count for usage.
pub(crate) fn fill_species_from_catalog(
    teams: &mut [LabmausDiscoverTeam],
    catalog: &std::collections::HashMap<String, String>,
) {
    for team in teams.iter_mut().filter(|t| t.pokemon_names.is_empty()) {
        team.pokemon_names = team
            .team
            .iter()
            .filter_map(|id| catalog.get(id).cloned())
            .collect();
    }
}

pub(crate) fn standings_from_labmaus(
    teams: &[LabmausDiscoverTeam],
    resolved: &[Vec<ShowdownEntry>],
) -> Vec<LimitlessStanding> {
    teams
        .iter()
        .zip(resolved.iter())
        .map(|(team, paste)| {
            let deck = if !paste.is_empty() {
                paste
                    .iter()
                    .map(|e| LimitlessDecklistEntry {
                        id: None,
                        name: None,
                        species: Some(e.species.clone()),
                        pokemon: None,
                        item: e.item.clone(),
                        ability: e.ability.clone(),
                        tera: None,
                        tera_type: e.tera_type.clone(),
                        moves: if e.moves.is_empty() {
                            None
                        } else {
                            Some(e.moves.clone())
                        },
                        nature: e.nature.clone(),
                    })
                    .collect::<Vec<_>>()
            } else {
                team.pokemon_names
                    .iter()
                    .map(|s| LimitlessDecklistEntry {
                        id: None,
                        name: None,
                        species: Some(s.clone()),
                        pokemon: None,
                        item: None,
                        ability: None,
                        tera: None,
                        tera_type: None,
                        moves: None,
                        nature: None,
                    })
                    .collect::<Vec<_>>()
            };
            LimitlessStanding {
                placing: team.placement,
                name: Some(team.player.clone()),
                player: None,
                country: team.country.clone(),
                decklist: if deck.is_empty() { None } else { Some(deck) },
                record: None,
                drop: None,
            }
        })
        .collect()
}

/// Estimate the set count behind one chaos entry from its histograms.
///
/// Chaos payloads publish either raw counts (item histogram sums to the set
/// count) or normalized ratios (sums to ≈1). Deriving the denominator from
/// the same histogram makes `histogram / sets` correct in both shapes.
/// Fallback order: items → abilities → tera → moves/4 (four move slots per
/// set). Entries with no histogram at all fall back to 1 so ratios pass
/// through unchanged.
fn sets_from_histograms(entry: &crate::adapters::smogon_client::ChaosEntry) -> f64 {
    let items: f64 = entry.items.values().sum();
    if items > 0.0 {
        return items;
    }
    let abilities: f64 = entry.abilities.values().sum();
    if abilities > 0.0 {
        tracing::warn!("smogon entry without item histogram; using abilities for sets");
        return abilities;
    }
    let tera: f64 = entry.tera_types.values().sum();
    if tera > 0.0 {
        tracing::warn!("smogon entry without item/ability histograms; using tera for sets");
        return tera;
    }
    let moves: f64 = entry.moves.values().sum();
    if moves > 0.0 {
        tracing::warn!("smogon entry without item/ability/tera histograms; using moves/4 for sets");
        return moves / 4.0;
    }
    1.0
}

pub(crate) fn snapshot_from_smogon(
    format: Format,
    chaos: ChaosStats,
    slug_used: &str,
    sprites: &SpriteMap,
) -> MetaSnapshot {
    // Base A globals: team_share(e) = Σ_species usage(species) × hist(e)/sets.
    // No renormalization to 100 — the sum is whatever the composition yields.
    let mut global_items: HashMap<String, f64> = HashMap::new();
    let mut global_moves: HashMap<String, f64> = HashMap::new();
    let mut global_abilities: HashMap<String, f64> = HashMap::new();

    for entry in chaos.data.values() {
        let sets = sets_from_histograms(entry);
        for (item, ratio) in &entry.items {
            *global_items
                .entry(usage_aggregator::prettify_public(item))
                .or_insert(0.0) += entry.usage * (ratio / sets);
        }
        for (mv, ratio) in &entry.moves {
            *global_moves
                .entry(usage_aggregator::prettify_public(mv))
                .or_insert(0.0) += entry.usage * (ratio / sets);
        }
        for (ab, ratio) in &entry.abilities {
            *global_abilities
                .entry(usage_aggregator::prettify_public(ab))
                .or_insert(0.0) += entry.usage * (ratio / sets);
        }
    }

    fn weighted_top(map: HashMap<String, f64>, limit: usize) -> Vec<UsageEntry> {
        let mut out: Vec<UsageEntry> = map
            .into_iter()
            .map(|(name, value)| UsageEntry {
                name,
                usage_percent: (value * 100.0) as f32,
                count: value.round() as u32,
            })
            .collect();
        sanitize_entries(&mut out, limit);
        out
    }

    let mut pokemon: Vec<PokemonUsage> = chaos
        .data
        .into_iter()
        .map(|(name, entry)| {
            let canonical = canonical_display_name(&name);
            let (primary, fallback, home) = lookup_sprite(sprites, &canonical);
            // Base B: every per-species list divides by this species' sets.
            let sets = sets_from_histograms(&entry);
            let sets_u32 = sets.round().max(0.0) as u32;
            let share =
                |hist: &std::collections::BTreeMap<String, f64>, limit: usize| -> Vec<UsageEntry> {
                    let mut out: Vec<UsageEntry> = hist
                        .iter()
                        .map(|(k, v)| UsageEntry {
                            name: usage_aggregator::prettify_public(k),
                            usage_percent: ((v / sets) * 100.0) as f32,
                            count: v.round().max(0.0) as u32,
                        })
                        .collect();
                    sanitize_entries(&mut out, limit);
                    out
                };
            let mut top_teammates: Vec<TeammateUsage> = entry
                .teammates
                .iter()
                .map(|(k, v)| {
                    let canonical_mate = canonical_display_name(k);
                    let (m_primary, m_fallback, m_home) = lookup_sprite(sprites, &canonical_mate);
                    TeammateUsage {
                        name: usage_aggregator::prettify_public(&canonical_mate),
                        usage_percent: (((v / sets) * 100.0) as f32).clamp(0.0, 100.0),
                        count: v.round().max(0.0) as u32,
                        sprite_url: m_primary,
                        sprite_fallback_url: m_fallback,
                        home_sprite_url: m_home,
                    }
                })
                .filter(|t| !invalid_entry_name(&t.name))
                .collect();
            top_teammates.sort_by(|a, b| {
                b.usage_percent
                    .partial_cmp(&a.usage_percent)
                    .unwrap_or(std::cmp::Ordering::Equal)
                    .then_with(|| a.name.cmp(&b.name))
            });
            top_teammates.truncate(5);
            PokemonUsage {
                species: usage_aggregator::prettify_public(&name),
                usage_percent: ((entry.usage * 100.0) as f32).clamp(0.0, 100.0),
                count: sets_u32,
                sets: sets_u32,
                top_items: share(&entry.items, 5),
                top_moves: share(&entry.moves, 6),
                top_abilities: share(&entry.abilities, 3),
                top_tera: share(&entry.tera_types, 5),
                top_teammates,
                top_natures: Vec::new(),
                common_movesets: Vec::new(),
                sprite_url: primary,
                sprite_fallback_url: fallback,
                home_sprite_url: home,
                win_rate: None,
                top_cut_rate: None,
                meta_score: None,
                tier: None,
                sources_covering: 0,
            }
        })
        .collect();
    pokemon.sort_by(|a, b| {
        b.usage_percent
            .partial_cmp(&a.usage_percent)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.species.cmp(&b.species))
    });

    MetaSnapshot {
        format,
        generated_at: Utc::now(),
        source: format!("Smogon ladder ({})", slug_used),
        // Smogon chaos data is a ladder snapshot rather than a tournament
        // aggregate: it publishes no real teams, so the team count stays 0
        // and the dashboard reads `source` to pick the right label.
        tournaments_used: 0,
        teams_analyzed: 0,
        primary_source: None,
        pokemon,
        top_items: weighted_top(global_items, aggregation::ITEM_TOP_N),
        top_moves: weighted_top(global_moves, 20),
        top_abilities: weighted_top(global_abilities, 10),
        top_tera: Vec::new(),
        from_date: None,
        to_date: None,
        sources: Vec::new(),
    }
}

fn lookup_sprite(sprites: &SpriteMap, canonical: &str) -> (String, Option<String>, Option<String>) {
    let key = canonical_id(canonical);
    if let Some(urls) = sprites.get(&key) {
        return urls.clone();
    }
    (
        primary_sprite_url(canonical),
        fallback_sprite_url(canonical),
        None,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn teams_without_names_take_their_species_from_the_catalog() {
        let catalog: std::collections::HashMap<String, String> = [
            ("727".to_string(), "Incineroar".to_string()),
            ("1000".to_string(), "Gholdengo".to_string()),
        ]
        .into();
        let mut teams = vec![LabmausDiscoverTeam {
            country: None,
            division: None,
            placement: Some(1),
            player: "p".into(),
            record: None,
            team: vec!["727".into(), "1000".into(), "9999".into()],
            pokemon_names: Vec::new(),
            team_url: "u".into(),
            tournament_id: None,
            tournament_name: None,
        }];
        fill_species_from_catalog(&mut teams, &catalog);
        assert_eq!(teams[0].pokemon_names, vec!["Incineroar", "Gholdengo"]);
    }

    /// Live diagnostic: cold time of each meta source on an empty cache.
    /// `cargo test --lib live_meta_source_timing -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore]
    async fn live_meta_source_timing() {
        let dir = std::env::temp_dir().join(format!("vgc-live-timing-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let state = crate::state::AppState::bootstrap(&dir.join("live.sqlite")).unwrap();
        state.regulations.ensure_fresh(true).await.unwrap();
        let format = Format::new(state.regulations.active_id().expect("active regulation"));
        let _ = tracing_subscriber::fmt()
            .with_env_filter("vgc_reporter_lib::services::meta_service=debug")
            .with_test_writer()
            .try_init();
        // A real install already has the static data (Pokédex, catalogs).
        let started = std::time::Instant::now();
        let _ = state.pokedex.all().await;
        let _ = state.pokedex.list_items().await;
        println!("static warm-up: {:?}", started.elapsed());
        let started = std::time::Instant::now();
        let _ = state.meta.get_meta(format.clone(), None, None, None).await;
        println!("get_meta cold: {:?}", started.elapsed());
        let started = std::time::Instant::now();
        let overview = state.meta.overview(format.clone(), None, None, None).await;
        println!(
            "overview after get_meta: {:?} ok={}",
            started.elapsed(),
            overview.is_ok()
        );
        let started = std::time::Instant::now();
        let _ = state.meta.overview(format.clone(), None, None, None).await;
        println!("overview warm: {:?}", started.elapsed());
        for source in [
            SourceId::Labmaus,
            SourceId::Limitless,
            SourceId::Infovgc,
            SourceId::Smogon,
            SourceId::Champteams,
        ] {
            let started = std::time::Instant::now();
            let _ = state
                .meta
                .get_meta(format.clone(), None, Some(source), None)
                .await;
            println!("{source:?}: {:?}", started.elapsed());
        }
        let started = std::time::Instant::now();
        let _ = state.meta.get_meta(format.clone(), None, None, None).await;
        println!("merged after sources: {:?}", started.elapsed());
    }

    /// Live diagnostic: cold latency and output of the weekly trends for the
    /// regulation in force. `cargo test --lib live_weekly_trends -- --ignored
    /// --nocapture`. Network, never in the normal suite.
    #[tokio::test]
    #[ignore]
    async fn live_weekly_trends() {
        let dir = std::env::temp_dir().join(format!("vgc-live-trends-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let state = crate::state::AppState::bootstrap(&dir.join("live.sqlite")).unwrap();
        state.regulations.ensure_fresh(true).await.unwrap();
        let format = Format::new(state.regulations.active_id().expect("active regulation"));
        let snapshot = state
            .meta
            .get_meta(format.clone(), None, None, None)
            .await
            .unwrap();
        for source in &snapshot.sources {
            println!(
                "source {:?}: {} teams, {} tournaments, weight {:.2}",
                source.source, source.teams, source.tournaments, source.weight
            );
        }
        let started = std::time::Instant::now();
        let trends = state.meta.weekly_trends(format.clone(), 6).await.unwrap();
        println!("cold: {:?}", started.elapsed());
        let started = std::time::Instant::now();
        state.meta.weekly_trends(format, 6).await.unwrap();
        println!("warm: {:?}", started.elapsed());
        for week in &trends.weeks {
            println!(
                "{} → {}: {} teams{}",
                week.from,
                week.to,
                week.teams,
                if week.insufficient { " (thin)" } else { "" }
            );
        }
        println!(
            "rising: {:?}",
            trends
                .rising
                .iter()
                .map(|t| (&t.species, t.change))
                .collect::<Vec<_>>()
        );
        println!(
            "falling: {:?}",
            trends
                .falling
                .iter()
                .map(|t| (&t.species, t.change))
                .collect::<Vec<_>>()
        );
    }
    use crate::adapters::smogon_client::{ChaosEntry, ChaosStats};
    use std::collections::BTreeMap;

    fn chaos_entry(
        usage: f64,
        moves: &[(&str, f64)],
        items: &[(&str, f64)],
        abilities: &[(&str, f64)],
        tera: &[(&str, f64)],
    ) -> ChaosEntry {
        ChaosEntry {
            usage,
            moves: moves.iter().map(|(k, v)| (k.to_string(), *v)).collect(),
            items: items.iter().map(|(k, v)| (k.to_string(), *v)).collect(),
            abilities: abilities.iter().map(|(k, v)| (k.to_string(), *v)).collect(),
            teammates: BTreeMap::new(),
            tera_types: tera.iter().map(|(k, v)| (k.to_string(), *v)).collect(),
        }
    }

    #[test]
    fn snapshot_from_smogon_populates_top_level() {
        let mut data = BTreeMap::new();
        data.insert(
            "Incineroar".into(),
            chaos_entry(
                0.5,
                &[("Fake Out", 0.9), ("Knock Off", 0.8)],
                &[("Safety Goggles", 0.4), ("Assault Vest", 0.3)],
                &[("Intimidate", 1.0)],
                &[("Ghost", 0.4), ("Dark", 0.3)],
            ),
        );
        data.insert(
            "Urshifu".into(),
            chaos_entry(
                0.3,
                &[("Wicked Blow", 0.95), ("Close Combat", 0.8)],
                &[("Focus Sash", 0.5), ("Choice Scarf", 0.2)],
                &[("Unseen Fist", 1.0)],
                &[("Fighting", 0.5), ("Dark", 0.3)],
            ),
        );
        data.insert(
            "Rillaboom".into(),
            chaos_entry(
                0.25,
                &[("Grassy Glide", 0.9), ("Fake Out", 0.6)],
                &[("Assault Vest", 0.4), ("Sitrus Berry", 0.3)],
                &[("Grassy Surge", 1.0)],
                &[("Fire", 0.4), ("Grass", 0.3)],
            ),
        );
        let chaos = ChaosStats { data };
        let sprites = SpriteMap::new();
        let snap = snapshot_from_smogon(Format::regulation_i(), chaos, "gen9vgc2026regi", &sprites);
        assert!(!snap.top_items.is_empty(), "top_items should be populated");
        assert!(!snap.top_moves.is_empty(), "top_moves should be populated");
        assert!(
            !snap.top_abilities.is_empty(),
            "top_abilities should be populated"
        );
        assert!(
            snap.top_tera.is_empty(),
            "top_tera is disabled while Regulation M-A is Tera-less"
        );
        assert_eq!(snap.pokemon.len(), 3);
        assert_eq!(
            snap.teams_analyzed, 0,
            "ladder data never counts as tournament teams"
        );
        assert!(snap.pokemon[0].usage_percent >= snap.pokemon[1].usage_percent);
    }

    #[test]
    fn sets_from_histograms_falls_back_in_order() {
        let with_items = chaos_entry(
            0.5,
            &[("Protect", 4.0)],
            &[("Life Orb", 400.0)],
            &[("Intimidate", 400.0)],
            &[],
        );
        assert_eq!(sets_from_histograms(&with_items), 400.0);
        let abilities_only =
            chaos_entry(0.5, &[("Protect", 4.0)], &[], &[("Intimidate", 300.0)], &[]);
        assert_eq!(sets_from_histograms(&abilities_only), 300.0);
        let tera_only = chaos_entry(0.5, &[("Protect", 4.0)], &[], &[], &[("Ghost", 200.0)]);
        assert_eq!(sets_from_histograms(&tera_only), 200.0);
        let moves_only = chaos_entry(
            0.5,
            &[
                ("Protect", 400.0),
                ("Fake Out", 400.0),
                ("Knock Off", 400.0),
                ("Parting Shot", 400.0),
            ],
            &[],
            &[],
            &[],
        );
        assert_eq!(sets_from_histograms(&moves_only), 400.0);
        let empty = chaos_entry(0.5, &[], &[], &[], &[]);
        assert_eq!(sets_from_histograms(&empty), 1.0);
    }

    fn team_snapshot(source: SourceId, teams: u32) -> SourceSnapshot {
        SourceSnapshot {
            provenance: SourceProvenance {
                source,
                declared_regulation: None,
                matches_active_format: true,
                teams,
                tournaments: 1,
                from_date: None,
                to_date: None,
                weight: 0.0,
                fetched_at: None,
                sample: None,
                warnings: Vec::new(),
                available: true,
                role: Some(source.role().as_str().to_string()),
            },
            entries: vec![SourceEntry {
                key: "incineroar".into(),
                display: "Incineroar".into(),
                canonical: "Incineroar".into(),
                usage_percent: 30.0,
                count: teams,
                sets: teams,
                win_rate: None,
                games: 0,
                top_cut_rate: None,
                top_items: Vec::new(),
                top_moves: Vec::new(),
                top_abilities: Vec::new(),
                top_tera: Vec::new(),
                top_natures: Vec::new(),
                top_teammates: Vec::new(),
                common_movesets: Vec::new(),
                sprite_url: String::new(),
                sprite_fallback_url: None,
                home_sprite_url: None,
            }],
            top_items: Vec::new(),
            top_moves: Vec::new(),
            top_abilities: Vec::new(),
            top_tera: Vec::new(),
        }
    }

    #[test]
    fn assemble_counts_only_real_team_sources_and_picks_primary() {
        let snap = assemble(
            Format::ma(),
            vec![
                team_snapshot(SourceId::Labmaus, 100),
                team_snapshot(SourceId::Champteams, 50),
                team_snapshot(SourceId::Smogon, 0),
            ],
        );
        assert_eq!(snap.teams_analyzed, 150);
        assert_eq!(snap.primary_source, Some(SourceId::Labmaus));

        let smogon_only = assemble(Format::ma(), vec![team_snapshot(SourceId::Smogon, 0)]);
        assert_eq!(smogon_only.teams_analyzed, 0);
        assert_eq!(smogon_only.primary_source, None);
    }

    fn dated_snapshot(
        source: SourceId,
        teams: u32,
        from: Option<&str>,
        to: Option<&str>,
    ) -> SourceSnapshot {
        let mut snap = team_snapshot(source, teams);
        snap.provenance.from_date = from.map(str::to_string);
        snap.provenance.to_date = to.map(str::to_string);
        snap
    }

    fn labmaus_tournament(id: serde_json::Value, name: &str, date: &str) -> LabmausTournament {
        LabmausTournament {
            id,
            name: name.into(),
            date: date.into(),
            division: None,
            num_players: None,
            regulation: "Regulation Set M-C".into(),
            status: None,
        }
    }

    fn discover_team(
        tournament_id: Option<serde_json::Value>,
        tournament_name: Option<&str>,
        url: &str,
    ) -> LabmausDiscoverTeam {
        LabmausDiscoverTeam {
            country: None,
            division: None,
            placement: None,
            player: "player".into(),
            record: None,
            team: Vec::new(),
            pokemon_names: Vec::new(),
            team_url: url.into(),
            tournament_id,
            tournament_name: tournament_name.map(str::to_string),
        }
    }

    #[test]
    fn assemble_uses_real_source_dates_not_the_query_window() {
        let snap = assemble(
            Format::mc(),
            vec![
                dated_snapshot(
                    SourceId::Labmaus,
                    10,
                    Some("2026-11-05"),
                    Some("2026-11-18"),
                ),
                dated_snapshot(
                    SourceId::Limitless,
                    5,
                    Some("2026-11-04"),
                    Some("2026-11-20"),
                ),
            ],
        );
        assert_eq!(snap.from_date.as_deref(), Some("2026-11-04"));
        assert_eq!(snap.to_date.as_deref(), Some("2026-11-20"));
    }

    #[test]
    fn assemble_clamps_future_data_to_today() {
        // The season ends in the future: data days must never go past today.
        let today = chrono::Utc::now().date_naive();
        let future = today + chrono::Duration::days(10);
        let snap = assemble(
            Format::mc(),
            vec![dated_snapshot(
                SourceId::Labmaus,
                10,
                Some("2026-11-04"),
                Some(&future.format("%Y-%m-%d").to_string()),
            )],
        );
        assert_eq!(
            snap.to_date.as_deref(),
            Some(today.format("%Y-%m-%d").to_string().as_str())
        );

        let all_future = assemble(
            Format::mc(),
            vec![dated_snapshot(
                SourceId::Labmaus,
                10,
                Some(
                    &(today + chrono::Duration::days(5))
                        .format("%Y-%m-%d")
                        .to_string(),
                ),
                Some(&future.format("%Y-%m-%d").to_string()),
            )],
        );
        let today_str = today.format("%Y-%m-%d").to_string();
        assert_eq!(all_future.from_date.as_deref(), Some(today_str.as_str()));
        assert_eq!(all_future.to_date.as_deref(), Some(today_str.as_str()));
    }

    #[test]
    fn assemble_without_source_dates_reports_none() {
        let snap = assemble(Format::mc(), vec![team_snapshot(SourceId::Smogon, 0)]);
        assert_eq!(snap.from_date, None);
        assert_eq!(snap.to_date, None);
    }

    #[test]
    fn labmaus_dates_use_real_tournament_min_max() {
        // Numeric vs string ids must normalize to the same key.
        let tournaments = vec![
            labmaus_tournament(serde_json::json!(7), "Early Cup", "2026-11-07"),
            labmaus_tournament(serde_json::json!("9"), "Late Cup", "2026-11-09"),
            labmaus_tournament(serde_json::json!(12), "Unattended Cup", "2026-11-12"),
        ];
        let teams = vec![
            discover_team(Some(serde_json::json!("7")), None, "https://pokepast.es/a"),
            discover_team(Some(serde_json::json!(9)), None, "https://pokepast.es/b"),
        ];
        let (from, to) = labmaus_provenance_dates(&teams, &tournaments, "2026-11-01", "2026-11-21");
        assert_eq!(from.as_deref(), Some("2026-11-07"));
        assert_eq!(to.as_deref(), Some("2026-11-09"));
    }

    #[test]
    fn labmaus_dates_fall_back_to_normalized_tournament_name() {
        let tournaments = vec![labmaus_tournament(
            serde_json::json!(30),
            "Torneo Nandu Santiago",
            "2026-11-10",
        )];
        let teams = vec![discover_team(
            None,
            Some("  torneo   ÑANDÚ  santiago "),
            "https://pokepast.es/c",
        )];
        let (from, to) = labmaus_provenance_dates(&teams, &tournaments, "2026-11-01", "2026-11-21");
        assert_eq!(from.as_deref(), Some("2026-11-10"));
        assert_eq!(to.as_deref(), Some("2026-11-10"));
    }

    #[test]
    fn labmaus_dates_without_match_use_chunk_bounds_and_warn_once() {
        use std::io::Write;
        use std::sync::Mutex;

        #[derive(Clone, Default)]
        struct LogBuf(Arc<Mutex<Vec<u8>>>);
        impl Write for LogBuf {
            fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
                self.0.lock().unwrap().extend_from_slice(buf);
                Ok(buf.len())
            }
            fn flush(&mut self) -> std::io::Result<()> {
                Ok(())
            }
        }
        impl<'a> tracing_subscriber::fmt::MakeWriter<'a> for LogBuf {
            type Writer = LogBuf;
            fn make_writer(&'a self) -> Self::Writer {
                self.clone()
            }
        }

        let buf = LogBuf::default();
        let subscriber = tracing_subscriber::fmt()
            .with_writer(buf.clone())
            .with_ansi(false)
            .with_max_level(tracing::Level::WARN)
            .finish();
        let teams = vec![discover_team(
            Some(serde_json::json!(999)),
            Some("Unknown Cup"),
            "https://pokepast.es/d",
        )];
        let tournaments = vec![labmaus_tournament(
            serde_json::json!(1),
            "Other Cup",
            "2026-11-05",
        )];
        let (from, to) = tracing::subscriber::with_default(subscriber, || {
            labmaus_provenance_dates(&teams, &tournaments, "2026-11-01", "2026-11-21")
        });
        assert_eq!(from.as_deref(), Some("2026-11-01"));
        assert_eq!(to.as_deref(), Some("2026-11-21"));
        let logged = String::from_utf8(buf.0.lock().unwrap().clone()).unwrap();
        assert_eq!(
            logged.matches("no tournament date matched").count(),
            1,
            "expected exactly one fallback warning, got: {logged}"
        );
    }

    #[test]
    fn champteams_window_discards_non_overlapping_source() {
        use crate::adapters::champteams_client::ChampteamsDataRange;
        let range = DateRange {
            from: chrono::NaiveDate::from_ymd_opt(2026, 11, 4).unwrap(),
            to: chrono::NaiveDate::from_ymd_opt(2026, 11, 21).unwrap(),
        };
        let stale = ChampteamsDataRange {
            earliest: Some("2026-06-17".into()),
            latest: Some("2026-09-07".into()),
            tournament_count: 243,
            team_count: 12_113,
        };
        assert!(!champteams_in_window(Some(&stale), range));
        let overlapping = ChampteamsDataRange {
            earliest: Some("2026-10-20".into()),
            latest: Some("2026-11-10".into()),
            tournament_count: 10,
            team_count: 100,
        };
        assert!(champteams_in_window(Some(&overlapping), range));
        // No declared range: cannot judge, must be kept.
        assert!(champteams_in_window(None, range));
        let empty = ChampteamsDataRange {
            earliest: None,
            latest: None,
            tournament_count: 0,
            team_count: 0,
        };
        assert!(champteams_in_window(Some(&empty), range));
        // A future payload that starts after the window is also discarded.
        let future = ChampteamsDataRange {
            earliest: Some("2026-12-05".into()),
            latest: None,
            tournament_count: 1,
            team_count: 1,
        };
        assert!(!champteams_in_window(Some(&future), range));
    }

    #[test]
    fn sanitize_snapshot_clamps_and_reports_once() {
        let mut snap = MetaSnapshot::empty(Format::ma());
        snap.pokemon.push(PokemonUsage {
            species: "Sneasler".into(),
            usage_percent: 150.0,
            count: 1,
            sets: 1,
            top_items: vec![
                UsageEntry {
                    name: "Life Orb".into(),
                    usage_percent: 824.5,
                    count: 1,
                },
                UsageEntry {
                    name: "nothing".into(),
                    usage_percent: 10.0,
                    count: 1,
                },
            ],
            top_moves: Vec::new(),
            top_abilities: Vec::new(),
            top_tera: Vec::new(),
            top_teammates: Vec::new(),
            top_natures: Vec::new(),
            common_movesets: Vec::new(),
            sprite_url: String::new(),
            sprite_fallback_url: None,
            home_sprite_url: None,
            win_rate: Some(120.0),
            top_cut_rate: Some(-5.0),
            meta_score: None,
            tier: None,
            sources_covering: 1,
        });
        sanitize_snapshot(&mut snap);
        let p = &snap.pokemon[0];
        assert_eq!(p.usage_percent, 100.0);
        assert_eq!(p.win_rate, Some(100.0));
        assert_eq!(p.top_cut_rate, Some(0.0));
        assert_eq!(p.top_items.len(), 1);
        assert_eq!(p.top_items[0].usage_percent, 100.0);
    }

    #[test]
    fn smogon_globals_compose_team_shares_without_renormalizing() {
        // Base A composition: Σ usage(species) × histogram/sets(species).
        // Goggles: 0.5×1.0 + 0.3×0.5 = 0.65 → 65%. Sash: 0.3×0.5 = 15%.
        // The old renormalization turned these into 81.25/18.75.
        let mut data = BTreeMap::new();
        data.insert(
            "Incineroar".into(),
            chaos_entry(
                0.5,
                &[("Fake Out", 1.0)],
                &[("Safety Goggles", 1.0)],
                &[("Intimidate", 1.0)],
                &[],
            ),
        );
        data.insert(
            "Urshifu".into(),
            chaos_entry(
                0.3,
                &[("Wicked Blow", 1.0)],
                &[("Safety Goggles", 0.5), ("Focus Sash", 0.5)],
                &[("Unseen Fist", 1.0)],
                &[],
            ),
        );
        let snap = snapshot_from_smogon(
            Format::regulation_i(),
            ChaosStats { data },
            "gen9vgc2026regi",
            &SpriteMap::new(),
        );
        let goggles = snap
            .top_items
            .iter()
            .find(|e| e.name == "Safety Goggles")
            .expect("goggles");
        let sash = snap
            .top_items
            .iter()
            .find(|e| e.name == "Focus Sash")
            .expect("sash");
        assert!(
            (goggles.usage_percent - 65.0).abs() < 0.5,
            "team share must not be renormalized, got {}",
            goggles.usage_percent
        );
        assert!(
            (sash.usage_percent - 15.0).abs() < 0.5,
            "got {}",
            sash.usage_percent
        );
    }

    #[test]
    fn smogon_per_species_lists_handle_raw_count_histograms() {
        // Captured-shape fixture: item histograms sum to the species' set
        // count (400) and move histograms to 4× that (1600). If upstream
        // changes its base, the sums stop matching and this test fails.
        let mut data = BTreeMap::new();
        data.insert(
            "Sneasler".into(),
            chaos_entry(
                0.4,
                &[
                    ("Acrobatics", 400.0),
                    ("Close Combat", 400.0),
                    ("Protect", 400.0),
                    ("Fake Out", 400.0),
                ],
                &[
                    ("Zebra Orb", 200.0),
                    ("Alpha Vest", 120.0),
                    ("Mid Berry", 80.0),
                ],
                &[("Poison Touch", 400.0)],
                &[],
            ),
        );
        let snap = snapshot_from_smogon(
            Format::regulation_i(),
            ChaosStats { data },
            "gen9vgc2026regi",
            &SpriteMap::new(),
        );
        let sne = &snap.pokemon[0];
        let zebra = sne
            .top_items
            .iter()
            .find(|e| e.name == "Zebra Orb")
            .expect("zebra orb");
        assert!(
            (zebra.usage_percent - 50.0).abs() < 0.01,
            "raw counts must divide by sets, got {}",
            zebra.usage_percent
        );
        let item_sum: f32 = sne.top_items.iter().map(|e| e.usage_percent).sum();
        assert!((item_sum - 100.0).abs() < 1.0, "got {item_sum}");
        let move_sum: f32 = sne.top_moves.iter().map(|e| e.usage_percent).sum();
        assert!(
            (move_sum - 400.0).abs() < 4.0,
            "moves must be set-base ≈400, got {move_sum}"
        );
        assert!(sne
            .top_moves
            .iter()
            .all(|e| (0.0..=100.0).contains(&e.usage_percent)));
        let ability = &sne.top_abilities[0];
        assert!((ability.usage_percent - 100.0).abs() < 0.01);
    }

    #[test]
    fn smogon_tera_excludes_nothing_and_empty_keys() {
        let mut data = BTreeMap::new();
        data.insert(
            "Sneasler".into(),
            chaos_entry(
                0.4,
                &[("Protect", 1.0)],
                &[("Life Orb", 1.0)],
                &[("Poison Touch", 1.0)],
                &[("", 0.2), ("nothing", 0.3), ("Ghost", 0.5)],
            ),
        );
        let snap = snapshot_from_smogon(
            Format::regulation_i(),
            ChaosStats { data },
            "gen9vgc2026regi",
            &SpriteMap::new(),
        );
        let tera = &snap.pokemon[0].top_tera;
        assert_eq!(tera.len(), 1, "only Ghost survives, got {tera:?}");
        assert_eq!(tera[0].name, "Ghost");
        assert!(
            (tera[0].usage_percent - 50.0).abs() < 0.5,
            "got {}",
            tera[0].usage_percent
        );
    }
}

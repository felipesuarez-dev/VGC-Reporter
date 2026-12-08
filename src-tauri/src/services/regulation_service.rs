//! Builds the dynamic regulation catalog from the official calendar and live
//! tournament sources. The catalog is published into `domain::regulation` so
//! `Format` and the rule registry can read it without extra plumbing.

use crate::adapters::official_regulation_client::is_official_form_suffix;
use crate::adapters::{LabmausClient, OfficialRegulationClient, OfficialStreamClient};
use crate::config;
use crate::domain::regulation::{
    self, LiveStreamScreen, OfficialLiveStream, RegulationConfidence, RegulationInfo,
    RegulationNewsItem, RegulationOrigin, RegulationSnapshot, RegulationSourceState,
    RegulationStatus, RegulationSyncStatus, RegulationWarning, RosterStatus, SeasonInfo,
};
use crate::domain::source_stats::SourceId;
use crate::error::AppError;
use crate::services::regulations::common::{canonical, is_mega_form, mega_base};
use crate::services::regulations::{
    rules_for_code, RegMaRules, RegMbRules, RegMcRules, RegulationRules,
};
use chrono::{DateTime, Datelike, Duration, NaiveDate, Utc};
use std::sync::RwLock;

#[derive(Clone)]
pub struct RegulationService {
    official: OfficialRegulationClient,
    stream: OfficialStreamClient,
    labmaus: LabmausClient,
    last_sync: std::sync::Arc<RwLock<Option<DateTime<Utc>>>>,
}

impl RegulationService {
    pub fn new(
        official: OfficialRegulationClient,
        stream: OfficialStreamClient,
        labmaus: LabmausClient,
    ) -> Self {
        // Publish the bundled archive immediately. Commands that do not go
        // through `get_regulations` (allowed lists, validate_team) still see a
        // usable catalog while the first network refresh happens.
        regulation::publish(static_snapshots());
        Self {
            official,
            stream,
            labmaus,
            last_sync: std::sync::Arc::new(RwLock::new(None)),
        }
    }

    /// Refresh the catalog. The static M-A/M-B/M-C snapshots are always
    /// published, even when both upstreams are down.
    pub async fn ensure_fresh(&self, force: bool) -> Result<(), AppError> {
        if !force {
            if let Ok(guard) = self.last_sync.read() {
                if let Some(last) = *guard {
                    if (Utc::now() - last).num_seconds() < config::TTL_REGULATION_CATALOG {
                        return Ok(());
                    }
                }
            }
        }

        let mut snapshots = static_snapshots();

        match self.official.discover(force).await {
            Ok((regulations, season)) => {
                if regulations.is_empty() {
                    tracing::warn!("official regulation index returned no entries");
                }
                let now = Utc::now();
                // Every recent regulation is applied: the one in force and the
                // announced one, so the catalog shows the next set as upcoming
                // without waiting for a release. The roster is downloaded for
                // BOTH: the announced set may publish it before it starts.
                let active_code = regulations
                    .iter()
                    .find(|reg| reg.start_at <= now && now < reg.end_at)
                    .map(|reg| reg.code.clone());
                let next_code = regulations
                    .iter()
                    .filter(|reg| reg.start_at > now)
                    .min_by_key(|reg| reg.start_at)
                    .map(|reg| reg.code.clone());
                let mut rosters: std::collections::HashMap<String, Vec<String>> =
                    std::collections::HashMap::new();
                let mut item_lists: std::collections::HashMap<String, Vec<String>> =
                    std::collections::HashMap::new();
                let mut codes: Vec<String> = Vec::new();
                if let Some(code) = &active_code {
                    codes.push(code.clone());
                }
                if let Some(code) = &next_code {
                    if !codes.contains(code) {
                        codes.push(code.clone());
                    }
                }
                for code in codes {
                    let Some(reg) = regulations.iter().find(|reg| reg.code == code) else {
                        continue;
                    };
                    // The items page is optional: without it the set keeps the
                    // inherited item list, which is still usable.
                    if let Some(url) = reg.items_url.as_deref() {
                        match self.official.items(url, force).await {
                            Ok(names) => {
                                item_lists.insert(code.clone(), names);
                            }
                            Err(e) => {
                                tracing::warn!(%code, error = %e, "official items fetch failed; keeping the inherited list");
                            }
                        }
                    }
                    match reg.roster_url.as_deref() {
                        Some(url) => match self.official.roster(url, force).await {
                            Ok(names) => {
                                rosters.insert(code, names);
                            }
                            Err(e) => {
                                tracing::warn!(%code, error = %e, "official roster fetch failed");
                            }
                        },
                        None => {
                            tracing::info!(
                                %code,
                                "official roster is not published yet; keeping the provisional list"
                            );
                        }
                    }
                }
                for reg in &regulations {
                    apply_official(
                        &mut snapshots,
                        reg,
                        season.as_ref(),
                        OfficialLists {
                            roster: rosters.get(&reg.code).map(Vec::as_slice),
                            items: item_lists.get(&reg.code).map(Vec::as_slice),
                        },
                    );
                }
            }
            Err(e) => tracing::warn!(error = %e, "official regulation discovery failed"),
        }

        // Only probe tournament labels when the official calendar has no
        // active regulation. While an official set is running there is no
        // decision to make, and the extra labmaus call would delay startup.
        let has_active = snapshots
            .iter()
            .any(|s| regulation::status_at(&s.info, Utc::now()) == RegulationStatus::Active);
        if !has_active {
            match self.detect_sources(&snapshots).await {
                Ok(extra) => snapshots.extend(extra),
                Err(e) => tracing::warn!(error = %e, "source-based regulation detection failed"),
            }
        }

        regulation::publish(snapshots);
        if let Ok(mut guard) = self.last_sync.write() {
            *guard = Some(Utc::now());
        }
        Ok(())
    }

    pub fn infos(&self) -> Vec<RegulationInfo> {
        if regulation::snapshots().is_empty() {
            regulation::publish(static_snapshots());
        }
        let now = Utc::now();
        let mut out: Vec<RegulationInfo> = regulation::snapshots()
            .into_iter()
            .map(|s| s.info)
            .collect();
        for info in &mut out {
            info.status = regulation::status_at(info, now);
            regulation::annotate_seasons(info, now);
        }
        out.sort_by(|a, b| a.start_at.cmp(&b.start_at));
        out
    }

    pub fn active_id(&self) -> Option<String> {
        let infos = self.infos();
        regulation::preferred_active(&infos).map(|info| info.id.clone())
    }

    pub fn status(&self) -> RegulationSyncStatus {
        let infos = self.infos();
        let active_id = self.active_id();
        let active = active_id
            .as_deref()
            .and_then(|id| infos.iter().find(|i| i.id == id));
        let last = self
            .last_sync
            .read()
            .ok()
            .and_then(|g| *g)
            .map(|d| d.to_rfc3339());
        RegulationSyncStatus {
            active_id,
            last_sync: last,
            calendar_pending: !infos.iter().any(|i| i.status == RegulationStatus::Active),
            origin: active.map(|i| i.origin),
            confidence: active.map(|i| i.confidence),
            official_roster: active
                .map(|i| i.origin == RegulationOrigin::Official)
                .unwrap_or(false),
            sources: active.map(|i| i.sources.clone()).unwrap_or_default(),
            warnings: active.map(|i| i.warnings.clone()).unwrap_or_default(),
        }
    }

    pub fn rules_for(&self, code: &str) -> Option<Box<dyn RegulationRules>> {
        rules_for_code(code)
    }

    /// Official news feed, shared by the Dashboard regulation view.
    pub async fn news(
        &self,
        force: bool,
        language: &str,
    ) -> Result<Vec<RegulationNewsItem>, AppError> {
        self.official.news(force, language).await
    }

    /// Official Play! Pokémon live broadcast, if there is one. `source` is the
    /// optional user override (channel URL, @handle or video URL).
    pub async fn live_stream(
        &self,
        force: bool,
        source: Option<&str>,
    ) -> Result<Option<OfficialLiveStream>, AppError> {
        self.stream.live(force, source).await
    }

    /// Resolve every configured screen. A failing screen stays visible as
    /// offline instead of hiding the whole panel.
    pub async fn live_screens(&self, force: bool, sources: Vec<String>) -> Vec<LiveStreamScreen> {
        let tasks = sources.into_iter().map(|source| {
            let client = self.stream.clone();
            async move {
                let official = is_official_source(&source);
                let label = stream_label(&source);
                let resolved = tokio::time::timeout(
                    std::time::Duration::from_secs(8),
                    client.live_with_filter(force, Some(&source), official),
                )
                .await;
                match resolved {
                    Ok(Ok(Some(stream))) => LiveStreamScreen {
                        source_url: source,
                        label,
                        official,
                        live: true,
                        video_id: Some(stream.video_id),
                        title: Some(stream.title),
                        url: Some(stream.url),
                        embed_url: Some(stream.embed_url),
                        thumbnail_url: Some(stream.thumbnail_url),
                        recent: None,
                    },
                    Ok(Ok(None)) => {
                        let recent = client
                            .recent(force, Some(&source), official)
                            .await
                            .ok()
                            .flatten();
                        offline_screen(source, label, official, recent)
                    }
                    Ok(Err(error)) => {
                        tracing::warn!(%error, source, "live screen unavailable");
                        offline_screen(source, label, official, None)
                    }
                    Err(_) => {
                        tracing::warn!(source, "live screen timed out");
                        offline_screen(source, label, official, None)
                    }
                }
            }
        });
        futures::future::join_all(tasks).await
    }

    /// Detect a new regulation from live tournament labels. This is the
    /// fallback that lets M-D appear even if the official page is late: one
    /// source with real decklists is enough to build a source-validated
    /// snapshot. Official data always replaces it when published.
    async fn detect_sources(
        &self,
        current: &[RegulationSnapshot],
    ) -> Result<Vec<RegulationSnapshot>, AppError> {
        let today = Utc::now().date_naive();
        let from = today - Duration::days(30);
        let tournaments = self
            .labmaus
            .get_completed_tournaments(
                &from.format("%Y-%m-%d").to_string(),
                &today.format("%Y-%m-%d").to_string(),
            )
            .await?;

        let mut labels: Vec<(String, NaiveDate)> = Vec::new();
        for t in &tournaments {
            let label = t.regulation.trim();
            if !label.starts_with("Regulation Set M-") {
                continue;
            }
            if let Ok(date) = NaiveDate::parse_from_str(&t.date, "%Y-%m-%d") {
                labels.push((label.to_string(), date));
            }
        }
        let known: Vec<String> = current.iter().map(|s| s.info.code.clone()).collect();
        let mut out = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for (label, first_date) in labels {
            if !seen.insert(label.clone()) {
                continue;
            }
            let code = label
                .trim_start_matches("Regulation Set ")
                .trim()
                .to_string();
            if known.contains(&code) {
                continue;
            }
            let from_teams = today - Duration::days(14);
            let teams = self
                .labmaus
                .get_discover_teams(
                    &from_teams.format("%Y-%m-%d").to_string(),
                    &today.format("%Y-%m-%d").to_string(),
                    &label,
                )
                .await
                .unwrap_or_default();
            if teams.is_empty() {
                continue;
            }
            let mut observed: Vec<String> = teams
                .iter()
                .flat_map(|t| t.pokemon_names.iter().cloned())
                .filter(|s| !s.trim().is_empty())
                .collect();
            observed.sort();
            observed.dedup();
            if observed.is_empty() {
                continue;
            }
            let base = RegMcRules::current();
            let mut species = observed;
            for name in base.allowed_species() {
                if !species.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
                    species.push(name);
                }
            }
            let items = base.allowed_items();
            let moves = base.allowed_moves();
            let megas: Vec<String> = species
                .iter()
                .filter(|s| is_mega_form(s))
                .cloned()
                .collect();
            let teams_count = teams.len() as u32;
            let confidence = if teams_count >= 10 {
                RegulationConfidence::Medium
            } else {
                RegulationConfidence::Low
            };
            let start_at = format!("{}T02:00:00Z", first_date.format("%Y-%m-%d"));
            let sources = source_states_for(&code, Some(&label), true);
            let info = RegulationInfo {
                id: format!("regulation-{}", code.to_ascii_lowercase()),
                label: format!("Regulation {code}"),
                code: code.clone(),
                start_at: start_at.clone(),
                end_at: None,
                status: RegulationStatus::Active,
                origin: RegulationOrigin::SourceValidated,
                confidence,
                seasons: Vec::new(),
                active_season: None,
                eligible_count: species.len(),
                new_species: Vec::new(),
                new_megas: Vec::new(),
                new_items: Vec::new(),
                new_moves: Vec::new(),
                sources,
                warnings: vec![RegulationWarning::SourceValidated {
                    source_count: 1,
                    teams: teams_count,
                }],
                roster_status: Some(RosterStatus::Provisional),
            };
            out.push(RegulationSnapshot {
                info,
                species,
                items,
                moves,
                megas,
                restricted: Vec::new(),
                max_restricted: 0,
                limitless_code: Some(code.clone()),
                labmaus_name: Some(label.clone()),
                smogon_slug: Some(format!(
                    "gen9championsvgc{}reg{}",
                    first_date.year(),
                    code.to_ascii_lowercase().replace('-', "")
                )),
                data_start: Some(first_date.format("%Y-%m-%d").to_string()),
                data_end: None,
            });
        }
        Ok(out)
    }
}

fn static_snapshots() -> Vec<RegulationSnapshot> {
    let ma = RegMaRules::current();
    let mb = RegMbRules::current();
    let mc = RegMcRules::current();
    let mut out = vec![
        static_snapshot(
            "M-A",
            ma.allowed_species(),
            ma.allowed_items(),
            ma.allowed_moves(),
        ),
        static_snapshot(
            "M-B",
            mb.allowed_species(),
            mb.allowed_items(),
            mb.allowed_moves(),
        ),
        static_snapshot(
            "M-C",
            mc.allowed_species(),
            mc.allowed_items(),
            mc.allowed_moves(),
        ),
    ];
    attach_diffs(&mut out);
    out
}

fn static_snapshot(
    code: &str,
    species: Vec<String>,
    items: Vec<String>,
    moves: Vec<String>,
) -> RegulationSnapshot {
    let (start, end, data_start, data_end, seasons) = static_calendar(code);
    let megas: Vec<String> = species
        .iter()
        .filter(|s| is_mega_form(s))
        .cloned()
        .collect();
    let info = RegulationInfo {
        id: format!("regulation-{}", code.to_ascii_lowercase()),
        label: format!("Regulation {code}"),
        code: code.to_string(),
        start_at: start,
        end_at: Some(end),
        status: RegulationStatus::Archived,
        origin: RegulationOrigin::SeedFallback,
        confidence: RegulationConfidence::High,
        seasons,
        active_season: None,
        eligible_count: species.len(),
        new_species: Vec::new(),
        new_megas: Vec::new(),
        new_items: Vec::new(),
        new_moves: Vec::new(),
        sources: source_states_for(code, None, false),
        warnings: Vec::new(),
        roster_status: Some(RosterStatus::Official),
    };
    RegulationSnapshot {
        info,
        species,
        items,
        moves,
        megas,
        restricted: Vec::new(),
        max_restricted: 0,
        limitless_code: Some(code.to_string()),
        labmaus_name: Some(format!("Regulation Set {code}")),
        smogon_slug: Some(format!(
            "gen9championsvgc2026reg{}",
            code.to_ascii_lowercase().replace('-', "")
        )),
        data_start,
        data_end,
    }
}

fn static_calendar(
    code: &str,
) -> (
    String,
    String,
    Option<String>,
    Option<String>,
    Vec<SeasonInfo>,
) {
    match code {
        "M-A" => (
            "2026-04-08T02:00:00Z".into(),
            "2026-06-17T01:59:00Z".into(),
            Some("2026-06-03".into()),
            Some("2026-06-16".into()),
            vec![
                season("M-1", "2026-04-08T02:00:00Z", "2026-05-13T01:59:00Z"),
                season("M-2", "2026-05-13T02:00:00Z", "2026-06-17T01:59:00Z"),
            ],
        ),
        "M-B" => (
            "2026-06-17T02:00:00Z".into(),
            "2026-09-09T01:59:00Z".into(),
            Some("2026-06-17".into()),
            Some("2026-09-08".into()),
            vec![
                season("M-3", "2026-06-17T02:00:00Z", "2026-07-08T01:59:00Z"),
                season("M-4", "2026-07-08T02:00:00Z", "2026-08-05T01:59:00Z"),
                season("M-5", "2026-08-05T02:00:00Z", "2026-09-09T01:59:00Z"),
            ],
        ),
        _ => (
            "2026-09-09T02:00:00Z".into(),
            "2026-12-02T01:59:00Z".into(),
            Some("2026-09-09".into()),
            Some("2026-12-01".into()),
            vec![
                season("M-6", "2026-09-09T02:00:00Z", "2026-10-07T01:59:00Z"),
                season("M-7", "2026-10-07T02:00:00Z", "2026-11-04T01:59:00Z"),
                season("M-8", "2026-11-04T02:00:00Z", "2026-12-02T01:59:00Z"),
            ],
        ),
    }
}

fn season(name: &str, start: &str, end: &str) -> SeasonInfo {
    SeasonInfo {
        name: name.into(),
        start_at: start.into(),
        end_at: end.into(),
        active: false,
    }
}

fn source_states_for(
    code: &str,
    labmaus: Option<&str>,
    labmaus_verified: bool,
) -> Vec<RegulationSourceState> {
    let mut out = vec![
        RegulationSourceState {
            source: SourceId::Labmaus,
            configured: true,
            verified: labmaus_verified,
            override_active: false,
            detail: labmaus
                .map(str::to_string)
                .or_else(|| Some(format!("Regulation Set {code}"))),
        },
        RegulationSourceState {
            source: SourceId::Limitless,
            configured: true,
            verified: false,
            override_active: false,
            detail: Some(code.to_string()),
        },
        RegulationSourceState {
            source: SourceId::Champteams,
            configured: true,
            verified: false,
            override_active: false,
            detail: Some("declared regulation read from payload".into()),
        },
        RegulationSourceState {
            source: SourceId::Smogon,
            configured: true,
            verified: false,
            override_active: false,
            detail: Some(format!(
                "gen9championsvgc…reg{} (resolved from the monthly index)",
                code.to_ascii_lowercase().replace('-', "")
            )),
        },
    ];
    for s in &mut out {
        if s.detail.as_deref() == Some("") {
            s.detail = None;
        }
    }
    out
}

fn attach_diffs(snapshots: &mut [RegulationSnapshot]) {
    for idx in 1..snapshots.len() {
        let prev_species: std::collections::HashSet<String> = snapshots[idx - 1]
            .species
            .iter()
            .map(|s| crate::services::regulations::common::canonical(s))
            .collect();
        let prev_items: std::collections::HashSet<String> = snapshots[idx - 1]
            .items
            .iter()
            .map(|s| crate::services::regulations::common::canonical(s))
            .collect();
        let prev_moves: std::collections::HashSet<String> = snapshots[idx - 1]
            .moves
            .iter()
            .map(|s| crate::services::regulations::common::canonical(s))
            .collect();
        let prev_megas: std::collections::HashSet<String> = snapshots[idx - 1]
            .megas
            .iter()
            .map(|s| crate::services::regulations::common::canonical(s))
            .collect();
        let new_species = snapshots[idx]
            .species
            .iter()
            .filter(|s| !prev_species.contains(&crate::services::regulations::common::canonical(s)))
            .cloned()
            .collect();
        let new_items = snapshots[idx]
            .items
            .iter()
            .filter(|s| !prev_items.contains(&crate::services::regulations::common::canonical(s)))
            .cloned()
            .collect();
        let new_moves = snapshots[idx]
            .moves
            .iter()
            .filter(|s| !prev_moves.contains(&crate::services::regulations::common::canonical(s)))
            .cloned()
            .collect();
        let new_megas = snapshots[idx]
            .megas
            .iter()
            .filter(|s| !prev_megas.contains(&crate::services::regulations::common::canonical(s)))
            .cloned()
            .collect();
        snapshots[idx].info.new_species = new_species;
        snapshots[idx].info.new_items = new_items;
        snapshots[idx].info.new_moves = new_moves;
        snapshots[idx].info.new_megas = new_megas;
    }
}

/// Official lists downloaded for one regulation. Both are optional: a preview
/// notice publishes neither, and each fetch can fail on its own.
#[derive(Debug, Clone, Copy, Default)]
struct OfficialLists<'a> {
    roster: Option<&'a [String]>,
    items: Option<&'a [String]>,
}

impl<'a> OfficialLists<'a> {
    fn roster(&self) -> Option<&'a [String]> {
        self.roster.filter(|names| !names.is_empty())
    }
    fn items(&self) -> Option<&'a [String]> {
        self.items.filter(|names| !names.is_empty())
    }
}

/// Species and Mega formes for a roster. The official eligible page lists base
/// species only, so the Megas are rebuilt: those of the previous set whose base
/// is still eligible, plus the ones the notice announces. They also go into the
/// species list, as in the static sets, so validation and the pickers see them.
fn official_species(
    roster: &[String],
    previous_megas: &[String],
    new_megas: &[String],
) -> (Vec<String>, Vec<String>) {
    let bases: std::collections::HashSet<String> = roster
        .iter()
        .map(|name| canonical(name.split('-').next().unwrap_or(name)))
        .collect();
    let mut megas: Vec<String> = previous_megas
        .iter()
        .filter(|mega| bases.contains(&canonical(mega_base(mega))))
        .cloned()
        .collect();
    for announced in new_megas {
        let name = crate::adapters::sprite_resolver::canonical_display_name(announced);
        if !megas.iter().any(|m| m.eq_ignore_ascii_case(&name)) {
            megas.push(name);
        }
    }
    let mut species: Vec<String> = roster
        .iter()
        .filter(|name| !is_mega_form(name))
        .cloned()
        .collect();
    for mega in &megas {
        if !species.iter().any(|s| s.eq_ignore_ascii_case(mega)) {
            species.push(mega.clone());
        }
    }
    (species, megas)
}

/// Base species that were not eligible in `previous`. A regional or alternate
/// form of an old species (`Raichu-Alola` when `Raichu` was legal) is not new.
fn new_species_since(species: &[String], previous: &[String]) -> Vec<String> {
    let previous: std::collections::HashSet<String> =
        previous.iter().map(|name| canonical(name)).collect();
    species
        .iter()
        .filter(|name| !is_mega_form(name))
        .filter(|name| {
            if previous.contains(&canonical(name)) {
                return false;
            }
            match name.split_once('-') {
                Some((base, form)) if is_official_form_suffix(form) => {
                    !previous.contains(&canonical(base))
                }
                _ => true,
            }
        })
        .cloned()
        .collect()
}

/// Mega formes of `megas` that `previous` did not have, spelled like `megas`
/// (`Heatran-Mega`), so the UI can filter one list by the other. The official
/// notice spells them `Mega Heatran` and can fail to parse; the difference
/// between the two sets is the reliable answer.
fn new_megas_since(megas: &[String], previous: &[String]) -> Vec<String> {
    let previous: std::collections::HashSet<String> =
        previous.iter().map(|name| canonical(name)).collect();
    megas
        .iter()
        .filter(|mega| !previous.contains(&canonical(mega)))
        .cloned()
        .collect()
}

/// Builds a catalog entry for a regulation this build never heard of.
///
/// The official calendar is the source of truth, so a new code (M-D, M-E, …)
/// must not wait for a release. Only the per-source identifiers are derived by
/// pattern, the restriction list is inherited from the previous set, and the
/// official lists replace the inherited ones as soon as they are published.
fn dynamic_snapshot(
    reg: &crate::adapters::official_regulation_client::OfficialRegulation,
    previous: Option<&RegulationSnapshot>,
    lists: OfficialLists,
) -> RegulationSnapshot {
    let code = reg.code.clone();
    let base = RegMcRules::current();
    let inherited_species = previous
        .map(|snap| snap.species.clone())
        .unwrap_or_else(|| base.allowed_species());
    let inherited_megas: Vec<String> =
        previous.map(|snap| snap.megas.clone()).unwrap_or_else(|| {
            inherited_species
                .iter()
                .filter(|s| is_mega_form(s))
                .cloned()
                .collect()
        });
    let source: Vec<String> = match lists.roster() {
        Some(names) => names.to_vec(),
        None => {
            // The official preview does not publish the full roster yet. Its
            // own “newly appear” list keeps the next set usable; the tiny
            // static seed is only a last resort for notices that omit it.
            let mut species = inherited_species.clone();
            let announced: Vec<String> = if reg.new_species.is_empty() {
                provisional_new_species(&code)
                    .iter()
                    .map(|name| (*name).to_string())
                    .collect()
            } else {
                reg.new_species.clone()
            };
            for name in announced {
                if !species.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
                    species.push(name);
                }
            }
            species
        }
    };
    let (species, megas) = official_species(&source, &inherited_megas, &reg.new_megas);
    let new_species = new_species_since(&species, &inherited_species);

    let slug_code = code.to_ascii_lowercase().replace('-', "");
    // Smogon keys the ladder by the SEASON year. A set that runs from Dec
    // 2026 to Mar 2027 lives under `gen9championsvgc2027…`.
    let year = reg.end_at.format("%Y").to_string();
    let mut warnings = Vec::new();
    let roster_status = if lists.roster().is_some() {
        RosterStatus::Official
    } else if previous.is_some() {
        warnings.push(RegulationWarning::OfficialRosterMissing);
        RosterStatus::Provisional
    } else {
        warnings.push(RegulationWarning::OfficialRosterMissing);
        RosterStatus::Missing
    };
    RegulationSnapshot {
        info: RegulationInfo {
            id: format!("regulation-{}", code.to_ascii_lowercase()),
            label: reg.label.clone(),
            code: code.clone(),
            start_at: reg.start_at.to_rfc3339(),
            end_at: Some(reg.end_at.to_rfc3339()),
            status: RegulationStatus::Upcoming,
            origin: RegulationOrigin::Official,
            confidence: RegulationConfidence::High,
            seasons: Vec::new(),
            active_season: None,
            eligible_count: species.len(),
            new_species,
            new_megas: new_megas_since(&megas, &inherited_megas),
            new_items: Vec::new(),
            new_moves: Vec::new(),
            sources: source_states_for(&code, None, false),
            warnings,
            roster_status: Some(roster_status),
        },
        species,
        items: lists
            .items()
            .map(<[String]>::to_vec)
            .or_else(|| previous.map(|snap| snap.items.clone()))
            .unwrap_or_else(|| base.allowed_items()),
        moves: previous
            .map(|snap| snap.moves.clone())
            .unwrap_or_else(|| base.allowed_moves()),
        megas,
        restricted: previous
            .map(|snap| snap.restricted.clone())
            .unwrap_or_default(),
        max_restricted: previous.map(|snap| snap.max_restricted).unwrap_or(1),
        limitless_code: Some(code.clone()),
        labmaus_name: Some(format!("Regulation Set {code}")),
        smogon_slug: Some(format!("gen9championsvgc{year}reg{slug_code}")),
        data_start: Some(reg.start_at.date_naive().format("%Y-%m-%d").to_string()),
        data_end: Some(
            (reg.end_at.date_naive() - Duration::days(1))
                .format("%Y-%m-%d")
                .to_string(),
        ),
    }
}

/// Species announced for a set whose official roster is not published yet.
/// This is a seed, not a substitute: `apply_official` replaces it with the
/// official eligible list as soon as the page exists.
fn provisional_new_species(code: &str) -> &'static [&'static str] {
    match code {
        "M-D" => &["Heatran", "Dondozo", "Tatsugiri"],
        _ => &[],
    }
}

fn apply_official(
    snapshots: &mut Vec<RegulationSnapshot>,
    reg: &crate::adapters::official_regulation_client::OfficialRegulation,
    season: Option<&crate::adapters::official_regulation_client::OfficialSeason>,
    lists: OfficialLists,
) {
    let start = reg.start_at.to_rfc3339();
    // The set this one replaces: the newest one that started before it.
    let previous = snapshots
        .iter()
        .filter(|snap| snap.info.code != reg.code && snap.info.start_at < start)
        .max_by(|a, b| a.info.start_at.cmp(&b.info.start_at))
        .cloned();
    // A regulation announced after this build must still enter the catalog:
    // the official calendar wins over the static fallback table.
    if !snapshots.iter().any(|snap| snap.info.code == reg.code) {
        snapshots.push(dynamic_snapshot(reg, previous.as_ref(), lists));
    }
    let Some(snap) = snapshots.iter_mut().find(|s| s.info.code == reg.code) else {
        return;
    };
    snap.info.start_at = start;
    snap.info.end_at = Some(reg.end_at.to_rfc3339());
    snap.info.origin = RegulationOrigin::Official;
    snap.info.confidence = RegulationConfidence::High;

    if let Some(names) = lists.roster() {
        // The official eligible page is authoritative: replace the
        // provisional/inherited list and rebuild the Mega forms from it.
        let previous_megas = previous
            .as_ref()
            .map(|p| p.megas.clone())
            .unwrap_or_else(|| snap.megas.clone());
        let (species, megas) = official_species(names, &previous_megas, &reg.new_megas);
        if let Some(previous) = &previous {
            snap.info.new_species = new_species_since(&species, &previous.species);
        }
        snap.species = species;
        snap.megas = megas;
        snap.info.roster_status = Some(RosterStatus::Official);
        snap.info
            .warnings
            .retain(|w| !matches!(w, RegulationWarning::OfficialRosterMissing));
    } else {
        // The notice can be updated after the first preview. Merge its new
        // species and Mega forms before (or instead of) the full roster.
        for name in &reg.new_species {
            if !snap
                .species
                .iter()
                .any(|existing| existing.eq_ignore_ascii_case(name))
            {
                snap.species.push(name.clone());
            }
        }
        let (species, megas) = official_species(&snap.species, &snap.megas, &reg.new_megas);
        snap.species = species;
        snap.megas = megas;
        if snap.species.is_empty() {
            snap.info.roster_status = Some(RosterStatus::Missing);
        } else if snap.info.roster_status.is_none() {
            snap.info.roster_status = Some(RosterStatus::Provisional);
        }
    }
    if let Some(items) = lists.items() {
        snap.items = items.to_vec();
    }
    if let Some(previous) = &previous {
        snap.info.new_megas = new_megas_since(&snap.megas, &previous.megas);
    }
    snap.info.eligible_count = snap.species.len();
    snap.data_start = Some(reg.start_at.date_naive().format("%Y-%m-%d").to_string());
    snap.data_end = Some(
        (reg.end_at.date_naive() - Duration::days(1))
            .format("%Y-%m-%d")
            .to_string(),
    );
    if let Some(season) = season {
        if season
            .regulation_code
            .as_deref()
            .map(|c| c == reg.code)
            .unwrap_or(true)
        {
            let new_season = SeasonInfo {
                name: season.name.clone(),
                start_at: season.start_at.to_rfc3339(),
                end_at: season.end_at.to_rfc3339(),
                active: false,
            };
            if let Some(existing) = snap
                .info
                .seasons
                .iter_mut()
                .find(|s| s.name == new_season.name)
            {
                *existing = new_season;
            } else {
                snap.info.seasons.push(new_season);
            }
            snap.info
                .seasons
                .sort_by(|a, b| a.start_at.cmp(&b.start_at));
        }
    }
}

fn is_official_source(url: &str) -> bool {
    let lower = url.to_lowercase();
    lower.contains("playpokemon") || lower.contains("play-pokemon")
}

fn stream_label(url: &str) -> String {
    let lower = url.to_lowercase();
    if lower.contains("playpokemon") {
        return "Play! Pokémon".into();
    }
    if lower.contains("yuksvgc") {
        return "YukS VGC".into();
    }
    if lower.contains("cybertronvgc") {
        return "CybertronVGC".into();
    }
    if lower.contains("wolfeyvgc") {
        return "WolfeyVGC".into();
    }
    if lower.contains("jamesbaek") {
        return "James Baek".into();
    }
    if lower.contains("pokealex") {
        return "PokeAlex".into();
    }
    if lower.contains("moxie2d") {
        return "Moxie2D".into();
    }
    if lower.contains("pokemonchampions") {
        return "Pokémon Champions".into();
    }
    if lower.contains("sekiam") {
        return "Sekiam".into();
    }
    if lower.contains("thatsaplusone") {
        return "THATSAplusONE".into();
    }
    if lower.contains("irnemesis") {
        return "IRNemesis".into();
    }
    if url.contains("tP09BzCEJqU") {
        return "inder".into();
    }
    if let Some(index) = url.find("/@") {
        let handle = url[index + 2..]
            .split(['/', '?', '#'])
            .next()
            .unwrap_or_default();
        if !handle.is_empty() {
            return format!("@{handle}");
        }
    }
    if let Some(id) = url
        .split("v=")
        .nth(1)
        .and_then(|value| value.split(['&', '#']).next())
    {
        if !id.is_empty() {
            return format!("YouTube · {id}");
        }
    }
    "YouTube".into()
}

fn offline_screen(
    source_url: String,
    label: String,
    official: bool,
    recent: Option<OfficialLiveStream>,
) -> LiveStreamScreen {
    LiveStreamScreen {
        source_url,
        label,
        official,
        live: false,
        video_id: None,
        title: None,
        url: None,
        embed_url: None,
        thumbnail_url: None,
        recent,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::format::Format;

    /// Live diagnostic: prints what the official M-D notice and roster
    /// produce today. Run with `cargo test --lib live_md_newcomers -- --ignored
    /// --nocapture`. Never part of the normal suite (network).
    #[tokio::test]
    #[ignore]
    async fn live_md_newcomers() {
        let dir = std::env::temp_dir().join("vgc-live-md");
        std::fs::create_dir_all(&dir).unwrap();
        let pool = crate::storage::init_pool(&dir.join("live.sqlite")).unwrap();
        let cache = std::sync::Arc::new(crate::storage::CacheRepo::new(pool));
        let http =
            std::sync::Arc::new(crate::adapters::http_client::HttpClient::new(cache).unwrap());
        let service = RegulationService::new(
            OfficialRegulationClient::new(http.clone()),
            OfficialStreamClient::new(http.clone()),
            LabmausClient::new(http),
        );
        service.ensure_fresh(true).await.unwrap();
        let md = regulation::snapshots()
            .into_iter()
            .find(|s| s.info.code == "M-D")
            .expect("M-D");
        println!("roster_status = {:?}", md.info.roster_status);
        println!("species = {}  megas = {}", md.species.len(), md.megas.len());
        println!(
            "new_species ({}) = {:?}",
            md.info.new_species.len(),
            md.info.new_species
        );
        println!(
            "new_megas ({}) = {:?}",
            md.info.new_megas.len(),
            md.info.new_megas
        );
    }

    fn official_md() -> crate::adapters::official_regulation_client::OfficialRegulation {
        use chrono::TimeZone;
        crate::adapters::official_regulation_client::OfficialRegulation {
            code: "M-D".into(),
            label: "Regulation M-D".into(),
            start_at: Utc.with_ymd_and_hms(2026, 12, 2, 2, 0, 0).unwrap(),
            end_at: Utc.with_ymd_and_hms(2027, 3, 3, 1, 59, 0).unwrap(),
            new_megas: vec!["Mega Heatran".into()],
            new_species: vec!["Heatran".into(), "Dondozo".into(), "Tatsugiri".into()],
            roster_url: None,
            items_url: None,
        }
    }

    fn official_mc() -> crate::adapters::official_regulation_client::OfficialRegulation {
        use chrono::TimeZone;
        crate::adapters::official_regulation_client::OfficialRegulation {
            code: "M-C".into(),
            label: "Regulation M-C".into(),
            start_at: Utc.with_ymd_and_hms(2026, 9, 9, 2, 0, 0).unwrap(),
            end_at: Utc.with_ymd_and_hms(2026, 12, 2, 1, 59, 0).unwrap(),
            new_megas: Vec::new(),
            new_species: Vec::new(),
            roster_url: Some("https://example.invalid/roster".into()),
            items_url: None,
        }
    }

    #[test]
    fn the_catalog_holds_the_active_and_the_announced_regulation() {
        // This is the whole point of the dynamic catalog: on 2026-11-26 the
        // active set is M-C and M-D is already announced. No code change, no
        // static entry: both come from the official calendar.
        let mut snapshots = static_snapshots();
        apply_official(
            &mut snapshots,
            &official_mc(),
            None,
            OfficialLists::default(),
        );
        apply_official(
            &mut snapshots,
            &official_md(),
            None,
            OfficialLists::default(),
        );
        // A fixed instant: `Utc::now()` made this test fail as soon as M-C ended.
        let now = chrono::DateTime::parse_from_rfc3339("2026-11-26T12:00:00Z")
            .unwrap()
            .with_timezone(&Utc);

        let active = snapshots
            .iter()
            .find(|snap| snap.info.code == "M-C")
            .expect("M-C");
        assert_eq!(
            regulation::status_at(&active.info, now),
            RegulationStatus::Active
        );

        let announced = snapshots
            .iter()
            .find(|snap| snap.info.code == "M-D")
            .expect("M-D must be listed as upcoming");
        assert_eq!(
            regulation::status_at(&announced.info, now),
            RegulationStatus::Upcoming
        );
        assert_eq!(announced.info.origin, RegulationOrigin::Official);
    }

    #[test]
    fn an_unknown_regulation_enters_the_catalog_with_official_dates() {
        let mut snapshots = static_snapshots();
        let before = snapshots.len();
        apply_official(
            &mut snapshots,
            &official_md(),
            None,
            OfficialLists::default(),
        );
        assert_eq!(snapshots.len(), before + 1);
        let added = snapshots
            .iter()
            .find(|snap| snap.info.code == "M-D")
            .expect("M-D must be added");
        assert_eq!(added.info.id, "regulation-m-d");
        assert_eq!(added.info.start_at, "2026-12-02T02:00:00+00:00");
        assert_eq!(added.labmaus_name.as_deref(), Some("Regulation Set M-D"));
        assert_eq!(
            added.smogon_slug.as_deref(),
            Some("gen9championsvgc2027regmd")
        );
        assert_eq!(added.data_start.as_deref(), Some("2026-12-02"));
        assert_eq!(added.data_end.as_deref(), Some("2027-03-02"));
        // The roster is not published yet: inherit M-C and add the announced
        // provisional species instead of shipping an empty allow-list.
        assert!(added.species.iter().any(|s| s == "Watchog"));
        assert!(added.species.iter().any(|s| s == "Heatran"));
        assert!(added.species.iter().any(|s| s == "Dondozo"));
        assert!(added.species.iter().any(|s| s == "Tatsugiri"));
        assert_eq!(added.info.roster_status, Some(RosterStatus::Provisional));
        assert!(added
            .info
            .warnings
            .contains(&RegulationWarning::OfficialRosterMissing));
    }

    #[test]
    fn the_announced_regulation_inherits_the_previous_rules_until_it_starts() {
        let mut snapshots = static_snapshots();
        let previous = snapshots
            .iter()
            .find(|s| s.info.code == "M-C")
            .cloned()
            .expect("M-C");
        apply_official(
            &mut snapshots,
            &official_md(),
            None,
            OfficialLists::default(),
        );
        let added = snapshots
            .iter()
            .find(|s| s.info.code == "M-D")
            .expect("M-D");
        assert_eq!(added.items, previous.items);
        assert_eq!(added.moves, previous.moves);
        assert_eq!(added.max_restricted, previous.max_restricted);
        // Same spelling as `megas`, so the UI can filter one list by the other.
        assert_eq!(added.info.new_megas, vec!["Heatran-Mega"]);
        assert!(added.megas.iter().any(|m| m == "Heatran-Mega"));
    }

    #[test]
    fn new_megas_are_the_megas_the_previous_set_did_not_have() {
        let mut snapshots = static_snapshots();
        let previous = snapshots
            .iter()
            .find(|s| s.info.code == "M-C")
            .cloned()
            .expect("M-C");
        let mut notice = official_md();
        // A notice the parser could not read must not erase the difference.
        notice.new_megas = Vec::new();
        notice.new_species = vec!["Heatran".into()];
        apply_official(&mut snapshots, &notice, None, OfficialLists::default());
        let md = snapshots
            .iter()
            .find(|s| s.info.code == "M-D")
            .expect("M-D");
        for mega in &md.info.new_megas {
            assert!(
                md.megas.contains(mega),
                "{mega} must be one of the set's Megas"
            );
            assert!(
                !previous
                    .megas
                    .iter()
                    .any(|old| canonical(old) == canonical(mega)),
                "{mega} was already legal in M-C"
            );
        }
        // Inherited Megas are never reported as new.
        assert!(md.info.new_megas.is_empty());
    }

    #[test]
    fn new_megas_follow_the_published_roster() {
        let mut snapshots = static_snapshots();
        let mc = snapshots
            .iter()
            .find(|s| s.info.code == "M-C")
            .cloned()
            .expect("M-C");
        let mut roster: Vec<String> = mc
            .species
            .iter()
            .filter(|s| !is_mega_form(s))
            .cloned()
            .collect();
        roster.extend(["Heatran".to_string(), "Tatsugiri".to_string()]);
        let mut notice = official_md();
        notice.new_megas = vec!["Mega Heatran".into(), "Mega Tatsugiri".into()];
        apply_official(
            &mut snapshots,
            &notice,
            None,
            OfficialLists {
                roster: Some(&roster),
                items: None,
            },
        );
        let md = snapshots
            .iter()
            .find(|s| s.info.code == "M-D")
            .expect("M-D");
        let mut news = md.info.new_megas.clone();
        news.sort();
        assert_eq!(news, vec!["Heatran-Mega", "Tatsugiri-Mega"]);
        assert_eq!(md.info.new_species.len(), 2, "{:?}", md.info.new_species);
    }

    #[test]
    fn publishing_the_roster_replaces_the_provisional_list() {
        let mut snapshots = static_snapshots();
        apply_official(
            &mut snapshots,
            &official_md(),
            None,
            OfficialLists::default(),
        );
        let roster = vec!["Heatran".to_string(), "Dondozo".to_string()];
        apply_official(
            &mut snapshots,
            &official_md(),
            None,
            OfficialLists {
                roster: Some(&roster),
                items: None,
            },
        );
        let added = snapshots
            .iter()
            .find(|s| s.info.code == "M-D")
            .expect("M-D");
        // The roster has no Mega formes; the announced Mega Heatran is added.
        assert_eq!(added.species, vec!["Heatran", "Dondozo", "Heatran-Mega"]);
        assert_eq!(added.info.roster_status, Some(RosterStatus::Official));
        assert!(!added
            .info
            .warnings
            .contains(&RegulationWarning::OfficialRosterMissing));
    }

    #[test]
    fn next_transition_returns_the_exact_utc_instant() {
        let mut infos = static_snapshots()
            .into_iter()
            .map(|s| s.info)
            .collect::<Vec<_>>();
        let md = dynamic_snapshot(&official_md(), None, OfficialLists::default()).info;
        infos.push(md);
        let now = chrono::DateTime::parse_from_rfc3339("2026-11-28T12:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let change = regulation::next_transition(&infos, now).expect("transition");
        assert_eq!(change.code, "M-D");
        assert_eq!(
            change.kind,
            crate::domain::regulation::RegulationChangeKind::Starts
        );
        assert_eq!(change.at, "2026-12-02T02:00:00+00:00");

        let after = chrono::DateTime::parse_from_rfc3339("2026-12-02T01:59:30Z")
            .unwrap()
            .with_timezone(&Utc);
        let change = regulation::next_transition(&infos, after).expect("transition");
        assert_eq!(change.code, "M-D");
        assert_eq!(
            change.kind,
            crate::domain::regulation::RegulationChangeKind::Starts
        );
        assert_eq!(change.at, "2026-12-02T02:00:00+00:00");
    }

    #[test]
    fn applying_the_same_regulation_twice_does_not_duplicate_it() {
        let mut snapshots = static_snapshots();
        apply_official(
            &mut snapshots,
            &official_md(),
            None,
            OfficialLists::default(),
        );
        apply_official(
            &mut snapshots,
            &official_md(),
            None,
            OfficialLists::default(),
        );
        assert_eq!(
            snapshots
                .iter()
                .filter(|snap| snap.info.code == "M-D")
                .count(),
            1
        );
    }

    #[test]
    fn a_published_roster_fills_the_dynamic_species_list() {
        let mut snapshots = static_snapshots();
        let roster = vec!["Heatran".to_string(), "Dondozo".to_string()];
        apply_official(
            &mut snapshots,
            &official_md(),
            None,
            OfficialLists {
                roster: Some(&roster),
                items: None,
            },
        );
        let added = snapshots
            .iter()
            .find(|snap| snap.info.code == "M-D")
            .expect("M-D must be added");
        assert_eq!(added.species, vec!["Heatran", "Dondozo", "Heatran-Mega"]);
        assert_eq!(added.info.eligible_count, 3);
        assert!(!added
            .info
            .warnings
            .contains(&RegulationWarning::OfficialRosterMissing));
    }

    /// The real M-D roster lists base species and official form names only.
    /// The catalog must still expose every Mega that stays legal, the four
    /// announced ones, and only the species that are actually new.
    #[test]
    fn m_d_roster_keeps_inherited_megas_and_adds_the_announced_ones() {
        let mut snapshots = static_snapshots();
        let mut md = official_md();
        md.new_megas = vec![
            "Mega Latias".into(),
            "Mega Latios".into(),
            "Mega Heatran".into(),
            "Mega Tatsugiri".into(),
        ];
        let roster: Vec<String> = [
            "Charizard",
            "Gengar",
            "Absol",
            "Meganium",
            "Raichu",
            "Raichu-Alola",
            "Latias",
            "Latios",
            "Heatran",
            "Tatsugiri",
            "Tatsugiri-Droopy",
            "Dondozo",
            "Incineroar",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        let items = vec!["Charizardite Y".to_string(), "Heatranite".to_string()];
        apply_official(
            &mut snapshots,
            &md,
            None,
            OfficialLists {
                roster: Some(&roster),
                items: Some(&items),
            },
        );
        let snap = snapshots
            .iter()
            .find(|s| s.info.code == "M-D")
            .expect("M-D");

        for mega in [
            "Charizard-Mega-X",
            "Charizard-Mega-Y",
            "Gengar-Mega",
            "Absol-Mega",
            "Absol-Mega-Z",
            "Meganium-Mega",
            "Latias-Mega",
            "Latios-Mega",
            "Heatran-Mega",
            "Tatsugiri-Mega",
        ] {
            assert!(
                snap.megas.iter().any(|m| m == mega),
                "missing {mega}: {:?}",
                snap.megas
            );
            assert!(
                snap.species.iter().any(|s| s == mega),
                "{mega} must be eligible"
            );
        }
        assert!(!snap.megas.iter().any(|m| m == "Meganium"));
        assert!(
            !snap.megas.iter().any(|m| m == "Salamence-Mega"),
            "Salamence left the roster"
        );
        assert_eq!(snap.items, items);

        let mut new = snap.info.new_species.clone();
        new.sort();
        assert_eq!(
            new,
            vec![
                "Dondozo",
                "Heatran",
                "Latias",
                "Latios",
                "Tatsugiri",
                "Tatsugiri-Droopy"
            ]
        );

        let rules = crate::services::regulations::dynamic::DynamicRules::from_snapshot(snap);
        let species_ok = |name: &str| {
            crate::services::regulations::common::OpenRoster::matches(&rules_species(&rules), name)
        };
        assert!(species_ok("Charizard-Mega-Y"));
        assert!(species_ok("Heatran-Mega"));
        assert!(!species_ok("Rillaboom-Mega"));
    }

    fn rules_species(
        rules: &crate::services::regulations::dynamic::DynamicRules,
    ) -> std::collections::HashSet<String> {
        rules
            .allowed_species()
            .iter()
            .map(|s| canonical(s))
            .collect()
    }

    #[test]
    fn static_catalog_has_the_three_champions_regulations() {
        let snaps = static_snapshots();
        let codes: Vec<&str> = snaps.iter().map(|s| s.info.code.as_str()).collect();
        assert_eq!(codes, vec!["M-A", "M-B", "M-C"]);
        assert!(snaps[2].species.iter().any(|s| s == "Watchog"));
        assert!(!snaps[2].species.iter().any(|s| s == "Patrat"));
    }

    #[test]
    fn m_c_season_is_m8_on_2026_11_21() {
        let infos = static_snapshots()
            .into_iter()
            .map(|s| s.info)
            .collect::<Vec<_>>();
        let mut mc = infos.into_iter().find(|i| i.code == "M-C").unwrap();
        regulation::annotate_seasons(
            &mut mc,
            chrono::DateTime::parse_from_rfc3339("2026-11-21T12:00:00Z")
                .unwrap()
                .with_timezone(&Utc),
        );
        assert_eq!(mc.active_season.map(|s| s.name), Some("M-8".into()));
    }

    #[test]
    fn static_window_closes_m_c_on_december_first() {
        assert_eq!(
            Format::mc().data_window().unwrap().1,
            chrono::NaiveDate::from_ymd_opt(2026, 12, 1)
        );
    }

    #[test]
    fn labels_the_default_live_screens() {
        assert_eq!(
            stream_label("https://www.youtube.com/@PlayPokemon"),
            "Play! Pokémon"
        );
        assert_eq!(stream_label("https://www.youtube.com/@yuksvgc"), "YukS VGC");
        assert_eq!(
            stream_label("https://www.youtube.com/@CybertronVGC"),
            "CybertronVGC"
        );
        assert_eq!(
            stream_label("https://www.youtube.com/@SomeChannel/streams"),
            "@SomeChannel"
        );
        assert_eq!(stream_label("https://www.youtube.com/@Sekiam"), "Sekiam");
        assert_eq!(
            stream_label("https://www.youtube.com/@IRNemesisTV"),
            "IRNemesis"
        );
        assert_eq!(
            stream_label("https://www.youtube.com/@THATSAplusONE"),
            "THATSAplusONE"
        );
        assert_eq!(
            stream_label("https://www.youtube.com/watch?v=tP09BzCEJqU"),
            "inder"
        );
        assert!(is_official_source("https://www.youtube.com/@PlayPokemon"));
        assert!(!is_official_source("https://www.youtube.com/@yuksvgc"));
    }
}

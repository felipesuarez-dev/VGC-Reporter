//! Builds the dynamic regulation catalog from the official calendar and live
//! tournament sources. The catalog is published into `domain::regulation` so
//! `Format` and the rule registry can read it without extra plumbing.

use crate::adapters::{LabmausClient, OfficialRegulationClient, OfficialStreamClient};
use crate::config;
use crate::domain::regulation::{
    self, LiveStreamScreen, OfficialLiveStream, RegulationConfidence, RegulationInfo,
    RegulationNewsItem, RegulationOrigin, RegulationSnapshot, RegulationSourceState,
    RegulationStatus, RegulationSyncStatus, RegulationWarning, RosterStatus, SeasonInfo,
};
use crate::domain::source_stats::SourceId;
use crate::error::AppError;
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
                        rosters.get(&reg.code).map(Vec::as_slice),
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
    pub async fn news(&self, force: bool) -> Result<Vec<RegulationNewsItem>, AppError> {
        self.official.news(force).await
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
                .filter(|s| s.to_ascii_lowercase().contains("mega"))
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
        .filter(|s| s.to_ascii_lowercase().contains("mega"))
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

/// Builds a catalog entry for a regulation this build never heard of.
///
/// The official calendar is the source of truth, so a new code (M-D, M-E, …)
/// must not wait for a release. Only the per-source identifiers are derived by
/// pattern, the restriction list is inherited from the previous set, and the
/// roster fills the allowed species as soon as the official page publishes it.
fn dynamic_snapshot(
    reg: &crate::adapters::official_regulation_client::OfficialRegulation,
    previous: Option<&RegulationSnapshot>,
    roster: Option<&[String]>,
) -> RegulationSnapshot {
    let code = reg.code.clone();
    let base = RegMcRules::current();
    let inherited_species = previous
        .map(|snap| snap.species.clone())
        .unwrap_or_else(|| base.allowed_species());
    let mut species = roster
        .filter(|names| !names.is_empty())
        .map(|names| names.to_vec())
        .unwrap_or_else(|| inherited_species.clone());
    // The official preview does not publish the new species yet. A small,
    // documented provisional seed keeps the next set usable; the official
    // roster replaces it the moment it is published.
    if roster.is_none() {
        for name in provisional_new_species(&code) {
            if !species.iter().any(|s| s.eq_ignore_ascii_case(name)) {
                species.push((*name).to_string());
            }
        }
    }
    let previous_keys: Vec<String> = inherited_species
        .iter()
        .map(|s| crate::services::regulations::common::canonical(s))
        .collect();
    let new_species: Vec<String> = species
        .iter()
        .filter(|s| !previous_keys.contains(&crate::services::regulations::common::canonical(s)))
        .cloned()
        .collect();

    let mut megas: Vec<String> = species
        .iter()
        .filter(|s| s.to_ascii_lowercase().contains("mega"))
        .cloned()
        .collect();
    for m in &reg.new_megas {
        let canonical = crate::adapters::sprite_resolver::canonical_display_name(m);
        if !megas.iter().any(|x| x.eq_ignore_ascii_case(&canonical)) {
            megas.push(canonical);
        }
    }
    let slug_code = code.to_ascii_lowercase().replace('-', "");
    // Smogon keys the ladder by the SEASON year. A set that runs from Dec
    // 2026 to Mar 2027 lives under `gen9championsvgc2027…`.
    let year = reg.end_at.format("%Y").to_string();
    let mut warnings = Vec::new();
    let roster_status = if roster.filter(|names| !names.is_empty()).is_some() {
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
            new_megas: reg.new_megas.clone(),
            new_items: Vec::new(),
            new_moves: Vec::new(),
            sources: source_states_for(&code, None, false),
            warnings,
            roster_status: Some(roster_status),
        },
        species,
        items: previous
            .map(|snap| snap.items.clone())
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
    roster: Option<&[String]>,
) {
    // A regulation announced after this build must still enter the catalog:
    // the official calendar wins over the static fallback table.
    if !snapshots.iter().any(|snap| snap.info.code == reg.code) {
        let previous = snapshots
            .iter()
            .max_by(|a, b| a.info.start_at.cmp(&b.info.start_at))
            .cloned();
        snapshots.push(dynamic_snapshot(reg, previous.as_ref(), roster));
    }
    if let Some(snap) = snapshots.iter_mut().find(|s| s.info.code == reg.code) {
        snap.info.start_at = reg.start_at.to_rfc3339();
        snap.info.end_at = Some(reg.end_at.to_rfc3339());
        snap.info.origin = RegulationOrigin::Official;
        snap.info.confidence = RegulationConfidence::High;
        snap.info.new_megas = reg.new_megas.clone();
        if let Some(names) = roster.filter(|names| !names.is_empty()) {
            // The official eligible page is authoritative: replace the
            // provisional/inherited list and rebuild the Mega forms from it.
            snap.species = names.to_vec();
            snap.info.eligible_count = names.len();
            snap.info.roster_status = Some(RosterStatus::Official);
            snap.info
                .warnings
                .retain(|w| !matches!(w, RegulationWarning::OfficialRosterMissing));
            snap.megas = names
                .iter()
                .filter(|s| s.to_ascii_lowercase().contains("mega"))
                .cloned()
                .collect();
            for m in &reg.new_megas {
                let canonical = crate::adapters::sprite_resolver::canonical_display_name(m);
                if !snap
                    .megas
                    .iter()
                    .any(|existing| existing.eq_ignore_ascii_case(&canonical))
                {
                    snap.megas.push(canonical);
                }
            }
        } else if snap.species.is_empty() {
            snap.info.roster_status = Some(RosterStatus::Missing);
        } else if snap.info.roster_status.is_none() {
            snap.info.roster_status = Some(RosterStatus::Provisional);
        }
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
        return;
    }

    // A regulation not compiled into the binary. The official roster is the
    // authoritative species list; items/moves/megas inherit from M-C until a
    // newer source has observed them.
    let base = RegMcRules::current();
    let species = roster
        .map(|s| s.to_vec())
        .unwrap_or_else(|| base.allowed_species());
    let mut megas: Vec<String> = species
        .iter()
        .filter(|s| s.to_ascii_lowercase().contains("mega"))
        .cloned()
        .collect();
    for m in &reg.new_megas {
        if !megas.iter().any(|x| x.eq_ignore_ascii_case(m)) {
            megas.push(m.clone());
        }
    }
    let info = RegulationInfo {
        id: format!("regulation-{}", reg.code.to_ascii_lowercase()),
        label: reg.label.clone(),
        code: reg.code.clone(),
        start_at: reg.start_at.to_rfc3339(),
        end_at: Some(reg.end_at.to_rfc3339()),
        status: RegulationStatus::Active,
        origin: RegulationOrigin::Official,
        confidence: RegulationConfidence::High,
        seasons: season
            .filter(|s| {
                s.regulation_code
                    .as_deref()
                    .map(|c| c == reg.code)
                    .unwrap_or(true)
            })
            .map(|s| {
                vec![SeasonInfo {
                    name: s.name.clone(),
                    start_at: s.start_at.to_rfc3339(),
                    end_at: s.end_at.to_rfc3339(),
                    active: false,
                }]
            })
            .unwrap_or_default(),
        active_season: None,
        eligible_count: species.len(),
        new_species: Vec::new(),
        new_megas: reg.new_megas.clone(),
        new_items: Vec::new(),
        new_moves: Vec::new(),
        sources: source_states_for(&reg.code, None, false),
        warnings: Vec::new(),
        roster_status: Some(if roster.filter(|names| !names.is_empty()).is_some() {
            RosterStatus::Official
        } else {
            RosterStatus::Provisional
        }),
    };
    snapshots.push(RegulationSnapshot {
        info,
        species,
        items: base.allowed_items(),
        moves: base.allowed_moves(),
        megas,
        restricted: Vec::new(),
        max_restricted: 0,
        limitless_code: Some(reg.code.clone()),
        labmaus_name: Some(format!("Regulation Set {}", reg.code)),
        smogon_slug: Some(format!(
            "gen9championsvgc{}reg{}",
            reg.start_at.year(),
            reg.code.to_ascii_lowercase().replace('-', "")
        )),
        data_start: Some(reg.start_at.date_naive().format("%Y-%m-%d").to_string()),
        data_end: Some(
            (reg.end_at.date_naive() - Duration::days(1))
                .format("%Y-%m-%d")
                .to_string(),
        ),
    });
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

    fn official_md() -> crate::adapters::official_regulation_client::OfficialRegulation {
        use chrono::TimeZone;
        crate::adapters::official_regulation_client::OfficialRegulation {
            code: "M-D".into(),
            label: "Regulation M-D".into(),
            start_at: Utc.with_ymd_and_hms(2026, 12, 2, 2, 0, 0).unwrap(),
            end_at: Utc.with_ymd_and_hms(2027, 3, 3, 1, 59, 0).unwrap(),
            new_megas: vec!["Mega Heatran".into()],
            roster_url: None,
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
            roster_url: Some("https://example.invalid/roster".into()),
        }
    }

    #[test]
    fn the_catalog_holds_the_active_and_the_announced_regulation() {
        // This is the whole point of the dynamic catalog: on 2026-11-26 the
        // active set is M-C and M-D is already announced. No code change, no
        // static entry: both come from the official calendar.
        let mut snapshots = static_snapshots();
        apply_official(&mut snapshots, &official_mc(), None, None);
        apply_official(&mut snapshots, &official_md(), None, None);
        let now = Utc::now();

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
        apply_official(&mut snapshots, &official_md(), None, None);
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
        apply_official(&mut snapshots, &official_md(), None, None);
        let added = snapshots
            .iter()
            .find(|s| s.info.code == "M-D")
            .expect("M-D");
        assert_eq!(added.items, previous.items);
        assert_eq!(added.moves, previous.moves);
        assert_eq!(added.max_restricted, previous.max_restricted);
        assert_eq!(added.info.new_megas, vec!["Mega Heatran"]);
    }

    #[test]
    fn publishing_the_roster_replaces_the_provisional_list() {
        let mut snapshots = static_snapshots();
        apply_official(&mut snapshots, &official_md(), None, None);
        let roster = vec!["Heatran".to_string(), "Dondozo".to_string()];
        apply_official(&mut snapshots, &official_md(), None, Some(&roster));
        let added = snapshots
            .iter()
            .find(|s| s.info.code == "M-D")
            .expect("M-D");
        assert_eq!(added.species, roster);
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
        let md = dynamic_snapshot(&official_md(), None, None).info;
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
        apply_official(&mut snapshots, &official_md(), None, None);
        apply_official(&mut snapshots, &official_md(), None, None);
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
        apply_official(&mut snapshots, &official_md(), None, Some(&roster));
        let added = snapshots
            .iter()
            .find(|snap| snap.info.code == "M-D")
            .expect("M-D must be added");
        assert_eq!(added.species, roster);
        assert_eq!(added.info.eligible_count, 2);
        assert!(!added
            .info
            .warnings
            .contains(&RegulationWarning::OfficialRosterMissing));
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

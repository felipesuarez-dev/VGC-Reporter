use crate::adapters::sprite_resolver::{
    canonical_display_name, fallback_sprite_url, primary_sprite_url,
};
use crate::adapters::victoryroad_client;
use crate::adapters::{
    ChampionshipEvent, ChampionshipsClient, LimitlessClient, LimitlessDecklistEntry,
    LimitlessStanding, LimitlessTournamentSummary, VictoryRoadClient,
};
use crate::domain::champions::{
    ChampionsReport, ChampionsSearchHit, ChampionsTournament, DecklistPokemon, SearchHitKind,
    TournamentStanding,
};
use crate::domain::format::Format;
use crate::error::AppError;
use crate::services::pokedex_service::PokedexService;
use chrono::{Duration, NaiveDate, Utc};
use futures::future::join_all;
use std::collections::{HashMap, HashSet};
use std::sync::Arc;

type SpriteMap = HashMap<String, (String, Option<String>, Option<String>)>;

#[derive(Clone)]
pub struct ChampionsReportService {
    limitless: LimitlessClient,
    pokedex: Arc<PokedexService>,
    championships: ChampionshipsClient,
    victory_road: VictoryRoadClient,
}

impl ChampionsReportService {
    pub fn new(
        limitless: LimitlessClient,
        pokedex: Arc<PokedexService>,
        championships: ChampionshipsClient,
        victory_road: VictoryRoadClient,
    ) -> Self {
        Self {
            limitless,
            pokedex,
            championships,
            victory_road,
        }
    }

    pub async fn list_recent(
        &self,
        format: Format,
        limit: usize,
        range: Option<(chrono::NaiveDate, chrono::NaiveDate)>,
    ) -> Result<ChampionsReport, AppError> {
        let raw = self
            .limitless
            .list_tournaments_in_range(format.clone(), range, limit.saturating_mul(3))
            .await?;

        let fetches = raw
            .iter()
            .map(|t| self.limitless.get_standings(&t.id))
            .collect::<Vec<_>>();
        let results = join_all(fetches).await;

        let mut kept: Vec<(ChampionsTournament, Option<LimitlessStanding>)> =
            Vec::with_capacity(raw.len());
        for (t, res) in raw.into_iter().zip(results) {
            let (has_any, champion) = match res {
                Ok(standings) => {
                    let champion = extract_champion(&standings);
                    (has_any_decklist(&standings), champion)
                }
                Err(e) => {
                    tracing::warn!("standings fetch failed for {}: {}", t.id, e);
                    (false, None)
                }
            };
            if has_any {
                let champion_name = champion
                    .as_ref()
                    .and_then(|s| s.name.clone())
                    .map(|n| n.trim().to_string())
                    .filter(|n| !n.is_empty());
                let champion_country = champion
                    .as_ref()
                    .and_then(|s| s.country.clone())
                    .map(|country| country.trim().to_uppercase())
                    .filter(|country| !country.is_empty());
                kept.push((
                    into_tournament(t, champion_name, champion_country),
                    champion,
                ));
                if kept.len() >= limit {
                    break;
                }
            }
        }

        // Resolve the champion sprites in one batch. This is at most
        // `limit * 6` names, not the full standings table.
        let champions = kept
            .iter()
            .filter_map(|(_, champion)| champion.clone())
            .collect::<Vec<_>>();
        let sprites = self.resolve_sprites(&champions).await;
        for (tournament, champion) in &mut kept {
            if let Some(champion) = champion {
                tournament.champion_team = champion
                    .decklist
                    .clone()
                    .unwrap_or_default()
                    .into_iter()
                    .filter_map(|entry| into_decklist_pokemon(entry, &sprites))
                    .collect();
            }
        }

        let official_tournaments = self.official_recent(format.clone(), range, limit).await;

        Ok(ChampionsReport {
            tournaments: kept.into_iter().map(|(t, _)| t).collect(),
            official_tournaments,
            fetched_at: Utc::now(),
        })
    }

    /// Official majors (Internationals, Regionals, Specials, Worlds) for the
    /// same window as the community list. The official calendar carries the
    /// dates and location; the event page adds the published cash prize and
    /// the Masters winner when results are available.
    async fn official_recent(
        &self,
        format: Format,
        range: Option<(NaiveDate, NaiveDate)>,
        limit: usize,
    ) -> Vec<ChampionsTournament> {
        let today = Utc::now().date_naive();
        let (from, to) = match range {
            Some((from, to)) => (from, to.min(today)),
            None => format
                .data_window()
                .map(|(start, end)| (start, end.unwrap_or(today).min(today)))
                .unwrap_or((today - Duration::days(90), today)),
        };
        if from > to {
            return Vec::new();
        }

        // Completed events come from the completed calendar, but an ongoing
        // major (for example LAIC on Sunday) is still listed as upcoming until
        // the organizer moves it. Merge both sources so it appears in the
        // past/recent panel on the same weekend it is being played.
        let mut events = Vec::new();
        match self.championships.list(true).await {
            Ok(completed) => events.extend(completed),
            Err(error) => tracing::warn!(%error, "completed official calendar unavailable"),
        }
        match self.championships.list(false).await {
            Ok(upcoming) => events.extend(upcoming),
            Err(error) => tracing::warn!(%error, "upcoming official calendar unavailable"),
        }
        if events.is_empty() {
            return Vec::new();
        }
        events.sort_by_key(|event| std::cmp::Reverse(event.start_date));
        let mut seen = HashSet::new();
        events.retain(|event| seen.insert(event.url.clone()));
        // An event can keep the previous ruleset after the in-game switch
        // (Las Vegas 2027 played M-C on 4–6 Dec, after M-D started on 2 Dec),
        // so a few weeks past the regulation's end are considered and each
        // candidate's declared ruleset decides.
        let regulation_end = format.data_window().and_then(|(_, end)| end);
        let grace = if regulation_end.is_some_and(|end| to >= end) {
            Duration::days(DECLARED_GRACE_DAYS)
        } else {
            Duration::zero()
        };
        let candidates: Vec<ChampionshipEvent> = events
            .into_iter()
            .filter(|event| {
                event.start_date <= today
                    && event.end_date >= from
                    && event.start_date <= to + grace
            })
            .take(limit.max(1) * 2)
            .collect();
        // Only events near a set boundary can be ambiguous; asking Victory
        // Road for every candidate (one at a time behind the host gate) kept
        // the Tournaments view loading for minutes on a cold cache.
        let regulation_start = format.data_window().map(|(start, _)| start);
        let declared = futures::future::join_all(candidates.iter().map(|event| {
            let near_boundary = near_boundary(event.start_date, regulation_start, regulation_end);
            let slugs = victoryroad_client::event_slugs(
                &event.url,
                &event.type_code,
                event.region.as_deref(),
            );
            let client = self.victory_road.clone();
            async move {
                if near_boundary {
                    client.event_regulation(&slugs).await
                } else {
                    None
                }
            }
        }))
        .await;
        let code = format.code();
        let mut selected = candidates
            .into_iter()
            .zip(declared)
            .filter(|(event, declared)| {
                belongs_to_regulation(event.start_date, declared.as_deref(), &code, to)
            })
            .map(|(event, _)| event)
            .take(limit.max(1))
            .collect::<Vec<_>>();
        if selected.is_empty() {
            return Vec::new();
        }

        let enrichments = selected
            .iter_mut()
            .map(|event| self.championships.enrich(event));
        futures::future::join_all(enrichments).await;

        selected.into_iter().map(into_official_tournament).collect()
    }

    pub async fn get_standings(
        &self,
        tournament_id: &str,
    ) -> Result<Vec<TournamentStanding>, AppError> {
        let raw = self.limitless.get_standings(tournament_id).await?;
        let sprites = self.resolve_sprites(&raw).await;
        Ok(raw
            .into_iter()
            .map(|s| into_standing(s, &sprites))
            .collect())
    }

    /// Search recent Champions tournaments for matches against tournament
    /// names, champion names, player names, and pokémon used in decklists.
    /// Returns up to `limit` hits ordered by tournament recency.
    ///
    /// The first call after a cold cache walks the standings of the most
    /// recent ~`scan` tournaments (default 25) via the cached Limitless
    /// client. Subsequent calls within the cache TTL are local-only.
    ///
    /// Queries shorter than 2 characters return an empty vec — the frontend
    /// is expected to fall back to its local filter for short queries.
    pub async fn search(
        &self,
        format: Format,
        query: &str,
        limit: usize,
    ) -> Result<Vec<ChampionsSearchHit>, AppError> {
        let q = query.trim().to_lowercase();
        if q.len() < 2 {
            return Ok(Vec::new());
        }

        let scan: usize = 25;
        let tournaments = self
            .limitless
            .list_tournaments_by_format(format, scan)
            .await?;

        let fetches = tournaments
            .iter()
            .map(|t| self.limitless.get_standings(&t.id))
            .collect::<Vec<_>>();
        let results = join_all(fetches).await;

        let mut hits: Vec<ChampionsSearchHit> = Vec::new();
        for (t, res) in tournaments.into_iter().zip(results) {
            let standings = match res {
                Ok(s) => s,
                Err(_) => continue,
            };
            let tour_name_lower = t.name.to_lowercase();
            let tour_id = t.id.clone();
            let tour_name = t.name.clone();
            let tour_date = t.date.clone();

            if tour_name_lower.contains(&q) {
                hits.push(ChampionsSearchHit {
                    tournament_id: tour_id.clone(),
                    tournament_name: tour_name.clone(),
                    tournament_date: tour_date.clone(),
                    kind: SearchHitKind::Tournament,
                    matched_text: t.name.clone(),
                    player_name: None,
                    player_placing: None,
                    player_pokemon: Vec::new(),
                });
            }

            for s in &standings {
                let player_name = s.name.clone().unwrap_or_default();
                let player_lower = player_name.to_lowercase();
                let placing = s.placing;
                let is_champion = placing == Some(1);
                let pokes: Vec<String> = s
                    .decklist
                    .as_ref()
                    .map(|d| {
                        d.iter()
                            .filter_map(decklist_display_name)
                            .map(|n| canonical_display_name(&n))
                            .collect()
                    })
                    .unwrap_or_default();

                if is_champion && !player_name.is_empty() && player_lower.contains(&q) {
                    hits.push(ChampionsSearchHit {
                        tournament_id: tour_id.clone(),
                        tournament_name: tour_name.clone(),
                        tournament_date: tour_date.clone(),
                        kind: SearchHitKind::Champion,
                        matched_text: player_name.clone(),
                        player_name: Some(player_name.clone()),
                        player_placing: placing,
                        player_pokemon: pokes.clone(),
                    });
                } else if !player_name.is_empty() && player_lower.contains(&q) {
                    hits.push(ChampionsSearchHit {
                        tournament_id: tour_id.clone(),
                        tournament_name: tour_name.clone(),
                        tournament_date: tour_date.clone(),
                        kind: SearchHitKind::Player,
                        matched_text: player_name.clone(),
                        player_name: Some(player_name.clone()),
                        player_placing: placing,
                        player_pokemon: pokes.clone(),
                    });
                }

                for poke in &pokes {
                    if poke.to_lowercase().contains(&q) {
                        hits.push(ChampionsSearchHit {
                            tournament_id: tour_id.clone(),
                            tournament_name: tour_name.clone(),
                            tournament_date: tour_date.clone(),
                            kind: SearchHitKind::Pokemon,
                            matched_text: poke.clone(),
                            player_name: if player_name.is_empty() {
                                None
                            } else {
                                Some(player_name.clone())
                            },
                            player_placing: placing,
                            player_pokemon: pokes.clone(),
                        });
                        break;
                    }
                }

                if hits.len() >= limit {
                    break;
                }
            }
            if hits.len() >= limit {
                break;
            }
        }

        hits.truncate(limit);
        Ok(hits)
    }

    /// Batch sprite resolution: every unique decklist display name across the
    /// full set of standings is resolved once via Pokédex. Keeps the sync
    /// `into_standing` testable without a live PokedexService while still
    /// inheriting pokedex URLs (Calyrex-Ice-Rider etc.) in production.
    async fn resolve_sprites(&self, standings: &[LimitlessStanding]) -> SpriteMap {
        let mut names: Vec<String> = standings
            .iter()
            .filter_map(|s| s.decklist.as_ref())
            .flat_map(|deck| deck.iter().filter_map(decklist_display_name))
            .map(|raw| canonical_display_name(&raw))
            .collect();
        names.sort();
        names.dedup();
        let mut out: SpriteMap = HashMap::with_capacity(names.len());
        for name in names {
            let urls = self.pokedex.sprite_urls_for(&name).await;
            out.insert(name, urls);
        }
        out
    }
}

fn has_any_decklist(standings: &[LimitlessStanding]) -> bool {
    standings
        .iter()
        .any(|s| s.decklist.as_ref().map(|d| !d.is_empty()).unwrap_or(false))
}

fn into_tournament(
    t: LimitlessTournamentSummary,
    champion_name: Option<String>,
    champion_country: Option<String>,
) -> ChampionsTournament {
    let url = format!("https://play.limitlesstcg.com/tournament/{}", t.id);
    ChampionsTournament {
        id: t.id,
        name: t.name,
        date: t.date,
        end_date: None,
        players: t.players,
        format: t.format,
        organizer_id: t.organizer_id,
        source: Some("limitless".into()),
        url: Some(url),
        location: None,
        country: None,
        tier: Some("community".into()),
        prize_pool: None,
        champion_name,
        champion_country,
        champion_team: Vec::new(),
    }
}

/// Days past a regulation's end in which an event may still declare it.
const DECLARED_GRACE_DAYS: i64 = 21;

/// The event starts within `DECLARED_GRACE_DAYS` of the regulation's start or
/// end, where an event may still use the previous or already the next set.
fn near_boundary(
    start: NaiveDate,
    reg_start: Option<NaiveDate>,
    reg_end: Option<NaiveDate>,
) -> bool {
    let close = |edge: NaiveDate| (start - edge).num_days().abs() <= DECLARED_GRACE_DAYS;
    reg_start.is_some_and(close) || reg_end.is_some_and(close)
}

/// An official event counts for regulation `code` when it declares it; with
/// no declaration, only by date (it must start inside the window).
fn belongs_to_regulation(
    start: NaiveDate,
    declared: Option<&str>,
    code: &str,
    window_end: NaiveDate,
) -> bool {
    match declared {
        Some(declared) => declared == code,
        None => start <= window_end,
    }
}

fn into_official_tournament(event: ChampionshipEvent) -> ChampionsTournament {
    ChampionsTournament {
        id: format!("official-{}", event.id),
        name: event.name,
        date: Some(event.start_date.to_string()),
        end_date: Some(event.end_date.to_string()),
        players: event.players,
        format: None,
        organizer_id: None,
        source: Some("play-pokemon".into()),
        url: Some(event.url),
        location: Some(event.location),
        country: event.country,
        tier: Some(event.type_code),
        prize_pool: event.prize_pool,
        champion_name: event.winner_name,
        champion_country: event.winner_country,
        champion_team: Vec::new(),
    }
}

fn extract_champion(standings: &[LimitlessStanding]) -> Option<LimitlessStanding> {
    standings
        .iter()
        .find(|s| s.placing == Some(1))
        .or_else(|| standings.first())
        .cloned()
}

fn decklist_display_name(e: &LimitlessDecklistEntry) -> Option<String> {
    e.species
        .clone()
        .or_else(|| e.pokemon.clone())
        .or_else(|| e.name.clone())
        .or_else(|| e.id.clone())
}

pub fn into_standing(s: LimitlessStanding, sprites: &SpriteMap) -> TournamentStanding {
    let (record_str, wins, losses, ties) = match s.record.as_ref() {
        Some(r) => (Some(r.display()), r.wins(), r.losses(), r.ties()),
        None => (None, 0, 0, 0),
    };
    TournamentStanding {
        placing: s.placing,
        player_name: s.name,
        player_id: s.player,
        country: s.country,
        record: record_str,
        wins,
        losses,
        ties,
        decklist: s
            .decklist
            .unwrap_or_default()
            .into_iter()
            .filter_map(|e| into_decklist_pokemon(e, sprites))
            .collect(),
    }
}

fn into_decklist_pokemon(
    e: LimitlessDecklistEntry,
    sprites: &SpriteMap,
) -> Option<DecklistPokemon> {
    let raw = decklist_display_name(&e)?;
    let display = canonical_display_name(&raw);
    let (sprite_url, sprite_fallback_url, home_sprite_url) =
        sprites.get(&display).cloned().unwrap_or_else(|| {
            (
                primary_sprite_url(&display),
                fallback_sprite_url(&display),
                None,
            )
        });
    Some(DecklistPokemon {
        sprite_url,
        sprite_fallback_url,
        home_sprite_url,
        id: e.id,
        name: display,
        item: e.item,
        ability: e.ability,
        tera_type: e.tera.or(e.tera_type),
        moves: e.moves.unwrap_or_default(),
        moves_estimated: false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::adapters::limitless_client::{LimitlessRecord, LimitlessRecordParts};

    fn day(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }

    /// Live diagnostic: which official majors land in M-C and M-D today.
    /// `cargo test --lib live_official_by_regulation -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore]
    async fn live_official_by_regulation() {
        let dir = std::env::temp_dir().join(format!("vgc-live-official-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let state = crate::state::AppState::bootstrap(&dir.join("live.sqlite")).unwrap();
        state.regulations.ensure_fresh(true).await.unwrap();
        for format in [Format::mc(), Format::md()] {
            let report = state
                .champions
                .list_recent(format.clone(), 20, None)
                .await
                .unwrap();
            let names: Vec<String> = report
                .official_tournaments
                .iter()
                .map(|t| format!("{} ({})", t.name, t.date.clone().unwrap_or_default()))
                .collect();
            println!("{}: {:?}", format.code(), names);
        }
    }

    #[test]
    fn las_vegas_counts_for_the_ruleset_it_was_played_with() {
        // Las Vegas 2027 (4–6 Dec 2026) played M-C after M-D started on 2 Dec.
        let vegas = day("2026-12-04");
        assert!(belongs_to_regulation(
            vegas,
            Some("M-C"),
            "M-C",
            day("2026-12-01")
        ));
        assert!(!belongs_to_regulation(
            vegas,
            Some("M-C"),
            "M-D",
            day("2026-12-06")
        ));
    }

    #[test]
    fn only_events_near_a_set_boundary_are_looked_up() {
        let (start, end) = (Some(day("2026-09-09")), Some(day("2026-12-01")));
        assert!(near_boundary(day("2026-12-04"), start, end), "Las Vegas");
        assert!(near_boundary(day("2026-09-18"), start, end), "first weeks");
        assert!(
            !near_boundary(day("2026-10-24"), start, end),
            "mid-season Puebla"
        );
    }

    #[test]
    fn undeclared_events_fall_back_to_their_dates() {
        assert!(belongs_to_regulation(
            day("2026-11-28"),
            None,
            "M-C",
            day("2026-12-01")
        ));
        // Inside the grace weeks but undeclared: not pulled into the old set.
        assert!(!belongs_to_regulation(
            day("2026-12-04"),
            None,
            "M-C",
            day("2026-12-01")
        ));
    }

    #[test]
    fn into_standing_maps_record_parts() {
        let raw = LimitlessStanding {
            placing: Some(1),
            name: Some("Alice".into()),
            player: Some("alice".into()),
            country: Some("US".into()),
            decklist: Some(vec![LimitlessDecklistEntry {
                id: Some("incineroar".into()),
                name: Some("Incineroar".into()),
                species: None,
                pokemon: None,
                item: Some("Safety Goggles".into()),
                ability: Some("Intimidate".into()),
                tera: Some("Ghost".into()),
                tera_type: None,
                moves: Some(vec!["Fake Out".into()]),
                nature: None,
            }]),
            record: Some(LimitlessRecord::Parts(LimitlessRecordParts {
                wins: 8,
                losses: 1,
                ties: 0,
            })),
            drop: None,
        };
        // Empty sprite map exercises the heuristic fallback — same behaviour
        // for species that aren't in the pokedex (or when pokedex fetch fails).
        let s = into_standing(raw, &SpriteMap::new());
        assert_eq!(s.placing, Some(1));
        assert_eq!(s.country.as_deref(), Some("US"));
        assert_eq!(s.record.as_deref(), Some("8-1-0"));
        assert_eq!(s.wins, 8);
        assert_eq!(s.decklist.len(), 1);
        assert_eq!(s.decklist[0].name, "Incineroar");
        assert_eq!(s.decklist[0].tera_type.as_deref(), Some("Ghost"));
        assert!(s.decklist[0].sprite_url.contains("incineroar"));
        assert!(s.decklist[0].home_sprite_url.is_none());
    }

    fn standing_with(decklist: Option<Vec<LimitlessDecklistEntry>>) -> LimitlessStanding {
        LimitlessStanding {
            placing: Some(1),
            name: Some("x".into()),
            player: None,
            country: None,
            decklist,
            record: None,
            drop: None,
        }
    }

    fn dummy_entry() -> LimitlessDecklistEntry {
        LimitlessDecklistEntry {
            id: Some("incineroar".into()),
            name: Some("Incineroar".into()),
            species: None,
            pokemon: None,
            item: None,
            ability: None,
            tera: None,
            tera_type: None,
            moves: None,
            nature: None,
        }
    }

    #[test]
    fn has_any_decklist_empty_vec() {
        assert!(!has_any_decklist(&[]));
    }

    #[test]
    fn has_any_decklist_none_field() {
        let s = [standing_with(None)];
        assert!(!has_any_decklist(&s));
    }

    #[test]
    fn has_any_decklist_empty_inner() {
        let s = [standing_with(Some(vec![]))];
        assert!(!has_any_decklist(&s));
    }

    #[test]
    fn has_any_decklist_populated() {
        let s = [
            standing_with(None),
            standing_with(Some(vec![dummy_entry()])),
        ];
        assert!(has_any_decklist(&s));
    }

    #[test]
    fn sprite_map_injection_overrides_heuristic() {
        let raw = LimitlessStanding {
            placing: Some(2),
            name: Some("Bob".into()),
            player: Some("bob".into()),
            country: Some("JP".into()),
            decklist: Some(vec![LimitlessDecklistEntry {
                id: Some("calyrex-shadow".into()),
                name: Some("Calyrex-Shadow".into()),
                species: None,
                pokemon: None,
                item: None,
                ability: None,
                tera: None,
                tera_type: None,
                moves: None,
                nature: None,
            }]),
            record: None,
            drop: None,
        };
        let mut sprites = SpriteMap::new();
        sprites.insert(
            "Calyrex-Shadow".into(),
            (
                "https://example/primary.png".into(),
                Some("https://example/dex.png".into()),
                Some("https://example/home.png".into()),
            ),
        );
        let s = into_standing(raw, &sprites);
        assert_eq!(s.decklist[0].sprite_url, "https://example/primary.png");
        assert_eq!(
            s.decklist[0].home_sprite_url.as_deref(),
            Some("https://example/home.png")
        );
    }

    #[test]
    fn champion_country_is_preserved_for_the_local_filter() {
        let summary = LimitlessTournamentSummary {
            id: "abc".into(),
            name: "Santiago Cup".into(),
            date: Some("2026-11-20".into()),
            players: Some(64),
            format: Some("M-C".into()),
            game: Some("VGC".into()),
            organizer_id: Some("limitless".into()),
        };
        let tournament = into_tournament(summary, Some("Ash".into()), Some("CL".into()));
        assert_eq!(tournament.champion_country.as_deref(), Some("CL"));
        assert_eq!(tournament.champion_name.as_deref(), Some("Ash"));
    }
}

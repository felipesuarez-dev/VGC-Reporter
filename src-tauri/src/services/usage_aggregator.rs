use crate::adapters::limitless_client::{LimitlessDecklistEntry, LimitlessStanding};
use crate::adapters::sprite_resolver::{
    canonical_display_name, canonical_id, fallback_sprite_url, primary_sprite_url,
};
use crate::domain::format::Format;
use crate::domain::usage_stats::{
    MetaSnapshot, MovesetUsage, PokemonUsage, TeammateUsage, UsageEntry,
};
use chrono::Utc;
use std::collections::{HashMap, HashSet};

/// Aggregates Limitless standings into a MetaSnapshot.
///
/// All top-level usage figures in the snapshot are **team-fraction**
/// (teams using X at least once / total teams). Species, items, moves and
/// abilities share this semantic so the Panel reads consistently: every
/// percentage answers "what share of teams use this?". A team carrying the
/// same item on three members contributes `1`, not `3`.
///
/// The per-Pokemon breakdowns inside `PokemonUsage` (`top_items`,
/// `top_moves`, `top_abilities`, `top_natures`, `top_teammates`,
/// `common_movesets`) are **set fractions**: they divide by the number of
/// sets (deck entries) observed for that species, so items/abilities/natures
/// sum ≈100 and moves sum ≈400 (four move slots per set).
///
/// The Smogon fallback path in `meta_service.rs` composes the same base A
/// globals from `usage × histogram/sets` and the same base B per-species
/// lists from `histogram/sets`.
pub fn aggregate(format: Format, standings: Vec<Vec<LimitlessStanding>>) -> MetaSnapshot {
    let tournaments_used = standings.len() as u32;

    let mut pokemon_count: HashMap<String, PokemonAccumulator> = HashMap::new();
    let mut items_count: HashMap<String, u32> = HashMap::new();
    let mut moves_count: HashMap<String, u32> = HashMap::new();
    let mut abilities_count: HashMap<String, u32> = HashMap::new();
    let mut total_teams: u32 = 0;

    for standings_list in standings {
        for standing in standings_list {
            let Some(deck) = standing.decklist else {
                continue;
            };
            if deck.is_empty() {
                continue;
            }
            total_teams += 1;

            // De-duplicate by canonical species id so a team that somehow
            // repeats a form still counts once toward the team-fraction.
            let mut seen_on_team: HashSet<String> = HashSet::new();

            // Per-team presence sets: the global top_items / top_moves /
            // top_abilities are team-fraction, so each unique name gets +1
            // per team regardless of how many slots carry it.
            let mut team_items: HashSet<String> = HashSet::new();
            let mut team_moves: HashSet<String> = HashSet::new();
            let mut team_abilities: HashSet<String> = HashSet::new();

            // (id, display, canonical) — canonical is the hyphenated form the
            // sprite CDN understands; display is the prettified version for UI.
            let teammates: Vec<(String, String, String)> = deck
                .iter()
                .filter_map(|d| {
                    d.species_name().map(|s| {
                        let canonical = canonical_display_name(s);
                        (canonical_id(s), prettify(&canonical), canonical)
                    })
                })
                .collect();

            for entry in &deck {
                let Some(species_raw) = entry.species_name() else {
                    continue;
                };
                let key = canonical_id(species_raw);
                let canonical = canonical_display_name(species_raw);
                let display = prettify(&canonical);
                let acc = pokemon_count
                    .entry(key.clone())
                    .or_insert_with(|| PokemonAccumulator::new(display, canonical));

                if seen_on_team.insert(key.clone()) {
                    acc.count += 1;
                }
                // One set per deck entry, even when a species repeats on a
                // team: each entry is its own set with its own item/moves.
                acc.sets += 1;

                accumulate(entry, acc);

                for (t_key, t_display, t_canonical) in &teammates {
                    if t_key != &key {
                        let slot =
                            acc.teammates
                                .entry(t_key.clone())
                                .or_insert_with(|| TeammateAcc {
                                    display: t_display.clone(),
                                    canonical: t_canonical.clone(),
                                    count: 0,
                                });
                        slot.count += 1;
                    }
                }

                if let Some(item) = entry.item.as_deref() {
                    let item = prettify(item);
                    if !item.is_empty() {
                        team_items.insert(item);
                    }
                }
                if let Some(moves) = &entry.moves {
                    for mv in moves {
                        let mv = prettify(mv);
                        if !mv.is_empty() {
                            team_moves.insert(mv);
                        }
                    }
                }
                if let Some(ability) = entry.ability.as_deref() {
                    let ability = prettify(ability);
                    if !ability.is_empty() {
                        team_abilities.insert(ability);
                    }
                }
            }

            for name in team_items {
                *items_count.entry(name).or_insert(0) += 1;
            }
            for name in team_moves {
                *moves_count.entry(name).or_insert(0) += 1;
            }
            for name in team_abilities {
                *abilities_count.entry(name).or_insert(0) += 1;
            }
        }
    }

    let teams_div = total_teams.max(1) as f32;

    let mut pokemon: Vec<PokemonUsage> = pokemon_count
        .into_values()
        .map(|acc| PokemonUsage {
            species: acc.display.clone(),
            usage_percent: (acc.count as f32 / teams_div) * 100.0,
            count: acc.count,
            sets: acc.sets,
            top_items: top_n_share(&acc.items, acc.sets, 5),
            top_moves: top_n_share(&acc.moves, acc.sets, 6),
            top_abilities: top_n_share(&acc.abilities, acc.sets, 3),
            top_tera: Vec::new(),
            top_teammates: top_teammates(&acc.teammates, acc.sets, 5),
            top_natures: top_n_share(&acc.natures, acc.sets, 5),
            common_movesets: top_movesets(&acc.movesets, acc.sets, 5),
            sprite_url: primary_sprite_url(&acc.canonical),
            sprite_fallback_url: fallback_sprite_url(&acc.canonical),
            home_sprite_url: None,
            win_rate: None,
            top_cut_rate: None,
            meta_score: None,
            tier: None,
            sources_covering: 0,
        })
        .collect();
    pokemon.sort_by(|a, b| b.usage_percent.partial_cmp(&a.usage_percent).unwrap());

    let top_items = top_n_by_teams(&items_count, total_teams, 15);
    let top_moves = top_n_by_teams(&moves_count, total_teams, 20);
    let top_abilities = top_n_by_teams(&abilities_count, total_teams, 10);

    MetaSnapshot {
        format,
        generated_at: Utc::now(),
        source: format!("Limitless VGC — {} tournaments", tournaments_used),
        tournaments_used,
        teams_analyzed: total_teams,
        primary_source: None,
        pokemon,
        top_items,
        top_moves,
        top_abilities,
        top_tera: Vec::new(),
        from_date: None,
        to_date: None,
        sources: Vec::new(),
    }
}

fn accumulate(entry: &LimitlessDecklistEntry, acc: &mut PokemonAccumulator) {
    if let Some(item) = entry.item.as_deref() {
        let item = prettify(item);
        if !item.is_empty() {
            *acc.items.entry(item).or_insert(0) += 1;
        }
    }
    if let Some(ability) = entry.ability.as_deref() {
        let ability = prettify(ability);
        if !ability.is_empty() {
            *acc.abilities.entry(ability).or_insert(0) += 1;
        }
    }
    if let Some(nature) = entry.nature.as_deref() {
        let nature = prettify(nature);
        if !nature.is_empty() {
            *acc.natures.entry(nature).or_insert(0) += 1;
        }
    }
    if let Some(moves) = &entry.moves {
        // A set lists each move once: duplicates inside one deck entry must
        // not inflate the move's set fraction.
        let mut seen: HashSet<String> = HashSet::new();
        for mv in moves {
            let mv = prettify(mv);
            if mv.is_empty() || !seen.insert(mv.clone()) {
                continue;
            }
            *acc.moves.entry(mv).or_insert(0) += 1;
        }
        let mut signature: Vec<String> = seen.into_iter().collect();
        if !signature.is_empty() {
            signature.sort();
            *acc.movesets.entry(signature).or_insert(0) += 1;
        }
    }
}

fn top_n_by_teams(map: &HashMap<String, u32>, total_teams: u32, n: usize) -> Vec<UsageEntry> {
    let total = total_teams.max(1) as f32;
    let mut out: Vec<UsageEntry> = map
        .iter()
        .map(|(name, count)| UsageEntry {
            name: name.clone(),
            usage_percent: (*count as f32 / total) * 100.0,
            count: *count,
        })
        .collect();
    sanitize_entries(&mut out, n);
    out
}

/// Top N as a fraction of the species' sets (base B). The denominator is the
/// real set count, never the sum of the histogram — items/abilities/natures
/// sum ≈100 and moves ≈400 by construction.
fn top_n_share(map: &HashMap<String, u32>, sets: u32, n: usize) -> Vec<UsageEntry> {
    let total = sets.max(1) as f32;
    let mut out: Vec<UsageEntry> = map
        .iter()
        .map(|(name, count)| UsageEntry {
            name: name.clone(),
            usage_percent: (*count as f32 / total) * 100.0,
            count: *count,
        })
        .collect();
    sanitize_entries(&mut out, n);
    out
}

/// Whether an entity key must never be published: empty/whitespace or the
/// upstream "no choice" sentinels.
pub fn invalid_entry_name(name: &str) -> bool {
    let name = name.trim();
    name.is_empty() || name.eq_ignore_ascii_case("nothing") || name.eq_ignore_ascii_case("none")
}

/// Drop invalid keys and non-finite values, clamp into [0, 100], sort
/// descending with a name tiebreak (determinism), then truncate. Sorting
/// happens BEFORE the cut so the most-used entity always survives.
pub fn sanitize_entries(entries: &mut Vec<UsageEntry>, limit: usize) {
    entries.retain(|e| !invalid_entry_name(&e.name) && e.usage_percent.is_finite());
    for e in entries.iter_mut() {
        e.usage_percent = e.usage_percent.clamp(0.0, 100.0);
    }
    entries.sort_by(|a, b| {
        b.usage_percent
            .partial_cmp(&a.usage_percent)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.name.cmp(&b.name))
    });
    entries.truncate(limit);
}

pub fn prettify_public(s: &str) -> String {
    prettify(s)
}

fn prettify(s: &str) -> String {
    // Replace underscores/dashes with spaces and Title Case words.
    let cleaned = s.replace(['_', '-'], " ");
    cleaned
        .split_whitespace()
        .map(|w| {
            let mut c = w.chars();
            match c.next() {
                Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

struct PokemonAccumulator {
    /// Prettified user-facing name ("Rotom Wash").
    display: String,
    /// Hyphenated canonical form ("Rotom-Wash") — the sprite resolver's
    /// expected input. We MUST NOT pass the prettified version to the CDN
    /// because the gen5 slug needs "-" to split base and forme.
    canonical: String,
    count: u32,
    /// Deck entries observed for this species — the base B denominator.
    sets: u32,
    items: HashMap<String, u32>,
    moves: HashMap<String, u32>,
    abilities: HashMap<String, u32>,
    teammates: HashMap<String, TeammateAcc>,
    natures: HashMap<String, u32>,
    movesets: HashMap<Vec<String>, u32>,
}

struct TeammateAcc {
    display: String,
    canonical: String,
    count: u32,
}

impl PokemonAccumulator {
    fn new(display: String, canonical: String) -> Self {
        Self {
            display,
            canonical,
            count: 0,
            sets: 0,
            items: HashMap::new(),
            moves: HashMap::new(),
            abilities: HashMap::new(),
            teammates: HashMap::new(),
            natures: HashMap::new(),
            movesets: HashMap::new(),
        }
    }
}

fn top_teammates(map: &HashMap<String, TeammateAcc>, sets: u32, n: usize) -> Vec<TeammateUsage> {
    let total = sets.max(1) as f32;
    let mut items: Vec<&TeammateAcc> = map
        .values()
        .filter(|t| !invalid_entry_name(&t.display))
        .collect();
    items.sort_by(|a, b| {
        b.count
            .cmp(&a.count)
            .then_with(|| a.display.cmp(&b.display))
    });
    items
        .into_iter()
        .take(n)
        .map(|t| TeammateUsage {
            name: t.display.clone(),
            usage_percent: ((t.count as f32 / total) * 100.0).clamp(0.0, 100.0),
            count: t.count,
            sprite_url: primary_sprite_url(&t.canonical),
            sprite_fallback_url: fallback_sprite_url(&t.canonical),
            home_sprite_url: None,
        })
        .collect()
}

fn top_movesets(map: &HashMap<Vec<String>, u32>, sets: u32, n: usize) -> Vec<MovesetUsage> {
    let total = sets.max(1) as f32;
    let mut items: Vec<(&Vec<String>, &u32)> = map.iter().collect();
    items.sort_by(|a, b| b.1.cmp(a.1).then_with(|| a.0.cmp(b.0)));
    items
        .into_iter()
        .take(n)
        .map(|(moves, count)| MovesetUsage {
            moves: moves.clone(),
            count: *count,
            usage_percent: ((*count as f32 / total) * 100.0).clamp(0.0, 100.0),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::adapters::limitless_client::{LimitlessDecklistEntry, LimitlessStanding};

    fn entry(species: &str) -> LimitlessDecklistEntry {
        LimitlessDecklistEntry {
            id: None,
            name: None,
            species: Some(species.to_string()),
            pokemon: None,
            item: None,
            ability: None,
            tera: None,
            tera_type: None,
            moves: None,
            nature: None,
        }
    }

    fn standing(deck: Vec<LimitlessDecklistEntry>) -> LimitlessStanding {
        LimitlessStanding {
            placing: Some(1),
            name: None,
            player: None,
            country: None,
            decklist: Some(deck),
            record: None,
            drop: None,
        }
    }

    #[test]
    fn teammates_are_prettified_not_canonical() {
        let standings = vec![vec![standing(vec![
            entry("fluttermane"),
            entry("iron-hands"),
            entry("Amoonguss"),
        ])]];
        let snap = aggregate(Format::ma(), standings);

        let flutter = snap
            .pokemon
            .iter()
            .find(|p| p.species == "Fluttermane")
            .expect("flutter mane should be present");

        let teammate_names: Vec<&str> = flutter
            .top_teammates
            .iter()
            .map(|e| e.name.as_str())
            .collect();

        assert!(teammate_names.contains(&"Iron Hands"));
        assert!(teammate_names.contains(&"Amoonguss"));
        assert!(
            flutter.top_teammates.iter().all(|e| e
                .name
                .chars()
                .next()
                .map(|c| c.is_ascii_uppercase())
                .unwrap_or(false)),
            "teammate display names should start with uppercase; got {teammate_names:?}"
        );
    }

    #[test]
    fn inverted_rotom_forms_are_normalized_to_canonical_display() {
        let standings = vec![vec![standing(vec![
            entry("Wash-Rotom"),
            entry("Heat-Rotom"),
            entry("Amoonguss"),
        ])]];
        let snap = aggregate(Format::ma(), standings);

        let species: Vec<&str> = snap.pokemon.iter().map(|p| p.species.as_str()).collect();

        assert!(
            species.contains(&"Rotom Wash"),
            "expected Rotom Wash display, got {species:?}"
        );
        assert!(
            species.contains(&"Rotom Heat"),
            "expected Rotom Heat display, got {species:?}"
        );
        assert!(
            !species
                .iter()
                .any(|s| *s == "Wash Rotom" || *s == "Heat Rotom"),
            "inverted forms should be normalized; got {species:?}"
        );
    }

    #[test]
    fn rotom_wash_keeps_hyphenated_sprite_slug() {
        // "Rotom Wash" (prettified, with space) used to reach primary_sprite_url
        // and collapse to "rotomwash" — a 404 on gen5. The fix routes the
        // canonical hyphenated form through the resolver so the URL keeps
        // the "-" the CDN expects.
        let standings = vec![vec![standing(vec![
            entry("Wash-Rotom"),
            entry("Amoonguss"),
        ])]];
        let snap = aggregate(Format::ma(), standings);
        let rotom = snap
            .pokemon
            .iter()
            .find(|p| p.species == "Rotom Wash")
            .expect("rotom wash should be present");
        assert!(
            rotom.sprite_url.ends_with("/rotom-wash.png"),
            "got {}",
            rotom.sprite_url
        );
        assert_eq!(
            rotom.sprite_fallback_url.as_deref(),
            Some("https://play.pokemonshowdown.com/sprites/dex/rotomwash.png")
        );
    }

    #[test]
    fn teammates_carry_sprite_urls() {
        let standings = vec![vec![standing(vec![
            entry("Wash-Rotom"),
            entry("Amoonguss"),
            entry("Incineroar"),
        ])]];
        let snap = aggregate(Format::ma(), standings);
        let amoonguss = snap
            .pokemon
            .iter()
            .find(|p| p.species == "Amoonguss")
            .expect("amoonguss");
        let rotom_mate = amoonguss
            .top_teammates
            .iter()
            .find(|t| t.name == "Rotom Wash")
            .expect("rotom wash teammate");
        assert!(
            rotom_mate.sprite_url.ends_with("/rotom-wash.png"),
            "got {}",
            rotom_mate.sprite_url
        );
        assert_eq!(
            rotom_mate.sprite_fallback_url.as_deref(),
            Some("https://play.pokemonshowdown.com/sprites/dex/rotomwash.png")
        );
    }

    fn loaded_entry(
        species: &str,
        item: &str,
        ability: &str,
        moves: &[&str],
    ) -> LimitlessDecklistEntry {
        LimitlessDecklistEntry {
            id: None,
            name: None,
            species: Some(species.to_string()),
            pokemon: None,
            item: Some(item.to_string()),
            ability: Some(ability.to_string()),
            tera: None,
            tera_type: None,
            moves: Some(moves.iter().map(|s| s.to_string()).collect()),
            nature: None,
        }
    }

    #[test]
    fn top_items_is_team_fraction_not_slot_fraction() {
        // One team with all 6 members carrying Safety Goggles must yield 100%,
        // not 600% (nor anything derived from "6 slots / 6 total slots").
        // Fake Out on 4 of 6 still yields 100% because the team as a whole
        // carries it; the per-Pokemon breakdown keeps the conditional view.
        let deck = vec![
            loaded_entry(
                "Incineroar",
                "Safety Goggles",
                "Intimidate",
                &["Fake Out", "Knock Off"],
            ),
            loaded_entry(
                "Amoonguss",
                "Safety Goggles",
                "Regenerator",
                &["Fake Out", "Spore"],
            ),
            loaded_entry(
                "Iron Hands",
                "Safety Goggles",
                "Quark Drive",
                &["Fake Out", "Drain Punch"],
            ),
            loaded_entry(
                "Rillaboom",
                "Safety Goggles",
                "Grassy Surge",
                &["Fake Out", "Wood Hammer"],
            ),
            loaded_entry("Dondozo", "Safety Goggles", "Unaware", &["Wave Crash"]),
            loaded_entry(
                "Tatsugiri",
                "Safety Goggles",
                "Commander",
                &["Draco Meteor"],
            ),
        ];
        let snap = aggregate(Format::ma(), vec![vec![standing(deck)]]);

        let goggles = snap
            .top_items
            .iter()
            .find(|e| e.name == "Safety Goggles")
            .expect("goggles should be in top_items");
        assert_eq!(goggles.count, 1, "one team carries goggles");
        assert!(
            (goggles.usage_percent - 100.0).abs() < 0.01,
            "got {}",
            goggles.usage_percent
        );

        let fake_out = snap
            .top_moves
            .iter()
            .find(|e| e.name == "Fake Out")
            .expect("fake out should be in top_moves");
        assert_eq!(fake_out.count, 1, "team-presence, not slot count");
        assert!(
            (fake_out.usage_percent - 100.0).abs() < 0.01,
            "got {}",
            fake_out.usage_percent
        );
    }

    #[test]
    fn top_items_splits_across_two_teams() {
        // Two teams, each uniformly carrying a different item: both items must
        // read 50% (team-fraction), not be renormalised to 100% each.
        let deck_a = vec![
            loaded_entry("Incineroar", "Safety Goggles", "Intimidate", &["Fake Out"]),
            loaded_entry("Amoonguss", "Safety Goggles", "Regenerator", &["Spore"]),
            loaded_entry(
                "Iron Hands",
                "Safety Goggles",
                "Quark Drive",
                &["Drain Punch"],
            ),
            loaded_entry(
                "Rillaboom",
                "Safety Goggles",
                "Grassy Surge",
                &["Wood Hammer"],
            ),
            loaded_entry("Dondozo", "Safety Goggles", "Unaware", &["Wave Crash"]),
            loaded_entry(
                "Tatsugiri",
                "Safety Goggles",
                "Commander",
                &["Draco Meteor"],
            ),
        ];
        let deck_b = vec![
            loaded_entry("Incineroar", "Assault Vest", "Intimidate", &["Fake Out"]),
            loaded_entry("Amoonguss", "Assault Vest", "Regenerator", &["Spore"]),
            loaded_entry(
                "Iron Hands",
                "Assault Vest",
                "Quark Drive",
                &["Drain Punch"],
            ),
            loaded_entry(
                "Rillaboom",
                "Assault Vest",
                "Grassy Surge",
                &["Wood Hammer"],
            ),
            loaded_entry("Dondozo", "Assault Vest", "Unaware", &["Wave Crash"]),
            loaded_entry("Tatsugiri", "Assault Vest", "Commander", &["Draco Meteor"]),
        ];
        let snap = aggregate(Format::ma(), vec![vec![standing(deck_a), standing(deck_b)]]);

        let goggles = snap
            .top_items
            .iter()
            .find(|e| e.name == "Safety Goggles")
            .expect("goggles");
        let vest = snap
            .top_items
            .iter()
            .find(|e| e.name == "Assault Vest")
            .expect("assault vest");
        assert!(
            (goggles.usage_percent - 50.0).abs() < 0.01,
            "got {}",
            goggles.usage_percent
        );
        assert!(
            (vest.usage_percent - 50.0).abs() < 0.01,
            "got {}",
            vest.usage_percent
        );
    }

    fn set_entry(
        species: &str,
        item: &str,
        ability: &str,
        nature: &str,
        moves: &[&str],
    ) -> LimitlessDecklistEntry {
        LimitlessDecklistEntry {
            id: None,
            name: None,
            species: Some(species.to_string()),
            pokemon: None,
            item: Some(item.to_string()),
            ability: Some(ability.to_string()),
            tera: None,
            tera_type: None,
            moves: Some(moves.iter().map(|s| s.to_string()).collect()),
            nature: Some(nature.to_string()),
        }
    }

    /// 400 Sneasler sets with a known distribution. Items sum to 400 (one per
    /// set), moves to 1600 (four per set). Teammates: Incineroar on 200 teams,
    /// Amoonguss on 100.
    fn sneasler_400_standings() -> Vec<LimitlessStanding> {
        (0..400)
            .map(|i| {
                let item = if i < 200 {
                    "zebra-orb"
                } else if i < 300 {
                    "alpha-vest"
                } else if i < 360 {
                    "beta-berry"
                } else if i < 390 {
                    "gamma-gear"
                } else if i < 398 {
                    "delta-dust"
                } else {
                    "epsilon-egg"
                };
                let ability = if i < 300 { "poison-touch" } else { "unburden" };
                let nature = if i < 240 { "jolly" } else { "adamant" };
                let mut moves = vec!["acrobatics", "close-combat", "protect"];
                moves.push(if i < 320 { "fake-out" } else { "u-turn" });
                let mut deck = vec![set_entry("sneasler", item, ability, nature, &moves)];
                if i < 200 {
                    deck.push(entry("incineroar"));
                }
                if i < 100 {
                    deck.push(entry("amoonguss"));
                }
                standing(deck)
            })
            .collect()
    }

    #[test]
    fn per_species_lists_divide_by_sets_400_set_fixture() {
        let snap = aggregate(Format::ma(), vec![sneasler_400_standings()]);
        let sne = snap
            .pokemon
            .iter()
            .find(|p| p.species == "Sneasler")
            .expect("sneasler");

        // Items: set fractions of the known distribution, sorted desc BEFORE
        // truncating. The most-used item is alphabetically the last one and
        // must survive the top-5 cut.
        assert_eq!(sne.top_items.len(), 5, "6 items, top-5 after sorting");
        assert_eq!(sne.top_items[0].name, "Zebra Orb");
        assert!(
            (sne.top_items[0].usage_percent - 50.0).abs() < 0.01,
            "got {}",
            sne.top_items[0].usage_percent
        );
        let item_sum: f32 = sne.top_items.iter().map(|e| e.usage_percent).sum();
        assert!(
            (item_sum - 99.5).abs() < 1.0,
            "items must sum ≈100 (set base), got {item_sum}"
        );

        // Abilities 75/25, natures 60/40.
        let poison = sne
            .top_abilities
            .iter()
            .find(|e| e.name == "Poison Touch")
            .expect("poison touch");
        assert!((poison.usage_percent - 75.0).abs() < 0.01);
        let jolly = sne
            .top_natures
            .iter()
            .find(|e| e.name == "Jolly")
            .expect("jolly");
        assert!((jolly.usage_percent - 60.0).abs() < 0.01);

        // Moves: four per set → set-base percentages sum ≈400, each ≤100.
        let move_sum: f32 = sne.top_moves.iter().map(|e| e.usage_percent).sum();
        assert!(
            (move_sum - 400.0).abs() < 4.0,
            "moves must sum ≈400 (set base), got {move_sum}"
        );
        let acro = sne
            .top_moves
            .iter()
            .find(|e| e.name == "Acrobatics")
            .expect("acrobatics");
        assert!((acro.usage_percent - 100.0).abs() < 0.01);

        // Teammates divide by the species' sets, not by the teammate total:
        // 200/400 = 50%, 100/400 = 25% (not 66.7/33.3).
        let inc = sne
            .top_teammates
            .iter()
            .find(|t| t.name == "Incineroar")
            .expect("incineroar teammate");
        assert!(
            (inc.usage_percent - 50.0).abs() < 0.01,
            "teammates must divide by sets, got {}",
            inc.usage_percent
        );
        let amo = sne
            .top_teammates
            .iter()
            .find(|t| t.name == "Amoonguss")
            .expect("amoonguss teammate");
        assert!((amo.usage_percent - 25.0).abs() < 0.01);

        // Every published value stays inside [0, 100].
        for list in [
            &sne.top_items,
            &sne.top_moves,
            &sne.top_abilities,
            &sne.top_natures,
        ] {
            assert!(list
                .iter()
                .all(|e| (0.0..=100.0).contains(&e.usage_percent)));
        }
        assert!(sne
            .top_teammates
            .iter()
            .all(|t| (0.0..=100.0).contains(&t.usage_percent)));
    }

    #[test]
    fn invalid_entity_keys_are_dropped() {
        let standings = vec![vec![
            standing(vec![set_entry(
                "sneasler",
                "nothing",
                "poison-touch",
                "jolly",
                &["protect"],
            )]),
            standing(vec![set_entry(
                "sneasler",
                "",
                "poison-touch",
                "jolly",
                &["protect"],
            )]),
            standing(vec![set_entry(
                "sneasler",
                "none",
                "poison-touch",
                "jolly",
                &["protect"],
            )]),
        ]];
        let snap = aggregate(Format::ma(), standings);
        let sne = snap
            .pokemon
            .iter()
            .find(|p| p.species == "Sneasler")
            .expect("sneasler");
        let valid = |name: &str| {
            !name.trim().is_empty()
                && !name.eq_ignore_ascii_case("nothing")
                && !name.eq_ignore_ascii_case("none")
        };
        assert!(
            sne.top_items.iter().all(|e| valid(&e.name)),
            "invalid item keys must be dropped, got {:?}",
            sne.top_items
        );
        assert!(snap.top_items.iter().all(|e| valid(&e.name)));
    }

    #[test]
    fn duplicate_moves_within_one_set_count_once() {
        let deck_entry = set_entry(
            "sneasler",
            "life-orb",
            "poison-touch",
            "jolly",
            &["protect", "protect", "fake-out"],
        );
        let standings = vec![vec![
            standing(vec![deck_entry.clone()]),
            standing(vec![deck_entry]),
        ]];
        let snap = aggregate(Format::ma(), standings);
        let sne = snap
            .pokemon
            .iter()
            .find(|p| p.species == "Sneasler")
            .expect("sneasler");
        let protect = sne
            .top_moves
            .iter()
            .find(|m| m.name == "Protect")
            .expect("protect");
        assert_eq!(protect.count, 2, "one count per set, not per slot");
        assert!((protect.usage_percent - 100.0).abs() < 0.01);
    }

    #[test]
    fn aggregate_output_is_deterministic() {
        let a = aggregate(Format::ma(), vec![sneasler_400_standings()]);
        let b = aggregate(Format::ma(), vec![sneasler_400_standings()]);
        assert_eq!(a.pokemon, b.pokemon);
        assert_eq!(a.top_items, b.top_items);
        assert_eq!(a.top_moves, b.top_moves);
        assert_eq!(a.top_abilities, b.top_abilities);
    }

    #[test]
    fn usage_percent_is_team_fraction_not_pick_fraction() {
        // Team-fraction: 1 team uses Incineroar, 1 team total → 100%.
        // Under the old pick-fraction divisor this would be 1/6 ≈ 16.7%.
        let deck = vec![
            entry("Incineroar"),
            entry("Amoonguss"),
            entry("Iron Hands"),
            entry("Rillaboom"),
            entry("Dondozo"),
            entry("Tatsugiri"),
        ];
        let snap = aggregate(Format::ma(), vec![vec![standing(deck)]]);
        let inc = snap
            .pokemon
            .iter()
            .find(|p| p.species == "Incineroar")
            .expect("incineroar");
        assert!(
            (inc.usage_percent - 100.0).abs() < 0.01,
            "got {}",
            inc.usage_percent
        );
    }
}

//! infovgc.com — the primary tournament-meta source for Pokémon Champions.
//!
//! The site publishes plain HTML tables (Next.js server render): a usage
//! table with teams/usage/win rate/adjusted win rate/Top 8 index, and one
//! cores table per core size. Both are read from public pages, cached, and
//! attributed in the UI.

use crate::adapters::sprite_resolver::canonical_display_name;
use crate::adapters::HttpClient;
use crate::config;
use crate::error::AppError;
use regex::Regex;
use scraper::{Html, Selector};
use std::sync::Arc;

#[derive(Debug, Clone, PartialEq)]
pub struct InfovgcSummary {
    pub tournaments: u32,
    pub teams: u32,
    pub games: u32,
    pub regulation: Option<String>,
    pub from_date: Option<String>,
    pub to_date: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct InfovgcUsageRow {
    pub species: String,
    pub teams: u32,
    pub usage_percent: f32,
    pub win_rate: f32,
    pub adj_win_rate: f32,
    pub top8_index: f32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct InfovgcCore {
    pub members: Vec<String>,
    pub teams: u32,
    pub usage_percent: f32,
    pub win_rate: f32,
    pub top8: u32,
}

#[derive(Clone)]
pub struct InfovgcClient {
    http: Arc<HttpClient>,
}

impl InfovgcClient {
    pub fn new(http: Arc<HttpClient>) -> Self {
        Self { http }
    }

    /// Usage table plus the summary chips (tournaments/teams/games, declared
    /// regulation and date range). The caller validates the regulation before
    /// using the numbers.
    pub async fn meta(
        &self,
        force: bool,
    ) -> Result<(InfovgcSummary, Vec<InfovgcUsageRow>), AppError> {
        let ttl = if force { 0 } else { config::TTL_INFOVGC };
        let bytes = self
            .http
            .get_cached(&format!("{}/meta", config::INFOVGC_BASE), ttl)
            .await?;
        parse_meta(&String::from_utf8_lossy(&bytes))
    }

    /// Cores of a given size (2, 3 or 4). The HTML table changes with the
    /// requested size; the row shape is the same.
    pub async fn cores(&self, size: u8, force: bool) -> Result<Vec<InfovgcCore>, AppError> {
        let ttl = if force { 0 } else { config::TTL_INFOVGC };
        let url = format!("{}/cores?size={size}", config::INFOVGC_BASE);
        let bytes = self.http.get_cached(&url, ttl).await?;
        parse_cores(&String::from_utf8_lossy(&bytes))
    }
}

pub fn parse_meta(html: &str) -> Result<(InfovgcSummary, Vec<InfovgcUsageRow>), AppError> {
    let summary = parse_summary(html);
    let document = Html::parse_document(html);
    let row_selector = Selector::parse("table tbody tr")
        .map_err(|e| AppError::Internal(format!("infovgc row selector: {e:?}")))?;
    let mut rows = Vec::new();
    let mut rejected = 0usize;
    for row in document.select(&row_selector) {
        let cells: Vec<String> = row
            .select(&Selector::parse("td").expect("static td selector"))
            .map(|cell| cell.text().collect::<String>().trim().to_string())
            .collect();
        if cells.len() < 8 {
            continue;
        }
        let Some(species) = infovgc_species_name(&cells[2]) else {
            rejected += 1;
            continue;
        };
        let teams = parse_u32(&cells[3]);
        let usage = parse_f32(&cells[4]);
        let win_rate = parse_f32(&cells[5]);
        let adj = parse_f32(&cells[6]);
        let top8 = parse_f32(&cells[7]);
        if teams == 0
            || !matches!(usage, Some(v) if (0.0..=100.0).contains(&v))
            || win_rate.is_none()
            || adj.is_none()
            || top8.is_none()
        {
            rejected += 1;
            continue;
        }
        rows.push(InfovgcUsageRow {
            species,
            teams,
            usage_percent: usage.unwrap_or(0.0),
            win_rate: win_rate.unwrap_or(0.0),
            adj_win_rate: adj.unwrap_or(0.0),
            top8_index: top8.unwrap_or(0.0),
        });
    }
    if rows.is_empty() {
        return Err(AppError::Validation(
            "infovgc usage table is empty or malformed".into(),
        ));
    }
    if rejected > 0 {
        tracing::warn!(rejected, "infovgc rows discarded by validation");
    }
    Ok((summary, rows))
}

pub fn parse_cores(html: &str) -> Result<Vec<InfovgcCore>, AppError> {
    let document = Html::parse_document(html);
    let row_selector = Selector::parse("table tbody tr")
        .map_err(|e| AppError::Internal(format!("infovgc cores selector: {e:?}")))?;
    let tag_selector = Selector::parse("span.mon-etiqueta[title]")
        .map_err(|e| AppError::Internal(format!("infovgc core tag selector: {e:?}")))?;
    let td_selector = Selector::parse("td").expect("static td selector");
    let mut out = Vec::new();
    for row in document.select(&row_selector) {
        let cells: Vec<String> = row
            .select(&td_selector)
            .map(|cell| cell.text().collect::<String>().trim().to_string())
            .collect();
        if cells.len() < 6 {
            continue;
        }
        let members: Vec<String> = row
            .select(&tag_selector)
            .filter_map(|tag| tag.value().attr("title"))
            .filter_map(infovgc_species_name)
            .collect();
        if members.len() < 2 {
            continue;
        }
        let Some(teams) = parse_u32_opt(&cells[1]) else {
            continue;
        };
        let usage = parse_f32(&cells[2]).unwrap_or(0.0);
        if teams == 0 || !(0.0..=100.0).contains(&usage) {
            continue;
        }
        out.push(InfovgcCore {
            members,
            teams,
            usage_percent: usage,
            win_rate: parse_f32(&cells[3]).unwrap_or(0.0),
            top8: parse_u32_opt(&cells[5]).unwrap_or(0),
        });
    }
    if out.is_empty() {
        return Err(AppError::Validation(
            "infovgc cores table is empty or malformed".into(),
        ));
    }
    Ok(out)
}

pub fn parse_summary(html: &str) -> InfovgcSummary {
    let number = |label: &str| -> u32 {
        let pattern = format!(r"<b>([\d,]+)</b>\s*{label}");
        Regex::new(&pattern)
            .ok()
            .and_then(|re| re.captures(html))
            .map(|c| parse_u32_opt(&c[1]).unwrap_or(0))
            .unwrap_or(0)
    };
    let regulation = Regex::new(r#"<span class="chip">(M-[A-Z])</span>"#)
        .ok()
        .and_then(|re| re.captures(html))
        .map(|c| c[1].to_string());
    let dates =
        Regex::new(r#"<span class="chip">(\d{2}/\d{2}/\d{2})\s*[–-]\s*(\d{2}/\d{2}/\d{2})</span>"#)
            .ok()
            .and_then(|re| re.captures(html));
    let parse_date = |raw: &str| {
        chrono::NaiveDate::parse_from_str(raw.trim(), "%d/%m/%y")
            .ok()
            .map(|d| d.format("%Y-%m-%d").to_string())
    };
    InfovgcSummary {
        tournaments: number("tournaments"),
        teams: number("teams"),
        games: number("games"),
        regulation,
        from_date: dates.as_ref().and_then(|c| parse_date(&c[1])),
        to_date: dates.as_ref().and_then(|c| parse_date(&c[2])),
    }
}

/// Normalize an infovgc label to the species display name used across the app.
///
/// infovgc writes forms in community prose (`Raichu (Mega Y)`, `Indeedee ♀`,
/// `Hisuian Arcanine`). The app's canonical form is Showdown's (`Raichu-Mega-Y`,
/// `Indeedee-F`, `Arcanine-Hisui`); `canonical_display_name` already knows the
/// regional, Rotom, Floette and Basculegion cases.
pub fn infovgc_species_name(raw: &str) -> Option<String> {
    let mut name = raw.trim().to_string();
    if name.is_empty() {
        return None;
    }
    // Gender symbols become Showdown suffixes.
    for (symbol, suffix) in [(" ♀", "-F"), (" ♂", "-M"), (" (F)", "-F"), (" (M)", "-M")] {
        if let Some(base) = name.strip_suffix(symbol) {
            name = format!("{base}{suffix}");
            break;
        }
    }
    // Rotom appliances are written modifier-first ("Wash Rotom").
    for form in ["Wash", "Heat", "Frost", "Fan", "Mow"] {
        if name.eq_ignore_ascii_case(&format!("{form} Rotom")) {
            name = format!("Rotom-{form}");
            break;
        }
    }
    // Parenthetical forms: "(Mega)", "(Mega X)", "(Mega Y)", "(Mega Z)".
    if let Some(open) = name.rfind(" (") {
        if name.ends_with(')') {
            let base = name[..open].trim();
            let form = name[open + 2..name.len() - 1].trim();
            if let Some(mega) = form.strip_prefix("Mega") {
                let suffix = mega.trim().replace(' ', "-");
                name = if suffix.is_empty() {
                    format!("{base}-Mega")
                } else {
                    format!("{base}-Mega-{suffix}")
                };
            }
        }
    }
    let canonical = canonical_display_name(&name);
    if canonical.trim().is_empty() {
        return None;
    }
    Some(canonical)
}

fn parse_f32(raw: &str) -> Option<f32> {
    let cleaned = raw.trim().trim_end_matches('%').replace([',', ' '], "");
    cleaned.parse::<f32>().ok().filter(|v| v.is_finite())
}

fn parse_u32(raw: &str) -> u32 {
    parse_u32_opt(raw).unwrap_or(0)
}

fn parse_u32_opt(raw: &str) -> Option<u32> {
    raw.trim().replace([',', ' '], "").parse::<u32>().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    const META: &str = include_str!("fixtures/infovgc/infovgc-meta.html");
    const CORES: &str = include_str!("fixtures/infovgc/infovgc-cores-3.html");

    #[test]
    fn parses_the_usage_table_and_summary() {
        let (summary, rows) = parse_meta(META).unwrap();
        assert_eq!(summary.regulation.as_deref(), Some("M-C"));
        assert_eq!(summary.tournaments, 554);
        assert_eq!(summary.teams, 27_672);
        assert_eq!(summary.games, 145_814);
        assert_eq!(summary.from_date.as_deref(), Some("2026-09-12"));
        assert_eq!(summary.to_date.as_deref(), Some("2026-11-28"));
        assert!(rows.len() >= 20);
        let rilla = rows.iter().find(|r| r.species == "Rillaboom").unwrap();
        assert_eq!(rilla.teams, 12_249);
        assert!((rilla.usage_percent - 44.3).abs() < 0.01);
        assert!((rilla.win_rate - 49.3).abs() < 0.01);
        assert!((rilla.top8_index - 0.94).abs() < 0.01);
    }

    #[test]
    fn parses_cores_of_three() {
        let cores = parse_cores(CORES).unwrap();
        assert!(cores.len() >= 20);
        let first = &cores[0];
        assert_eq!(first.members, vec!["Incineroar", "Rillaboom"]);
        assert_eq!(first.teams, 5_985);
        assert!((first.usage_percent - 21.6).abs() < 0.01);
    }

    #[test]
    fn normalizes_mega_gender_and_regional_labels() {
        let cases = [
            ("Raichu (Mega Y)", "Raichu-Mega-Y"),
            ("Charizard (Mega Y)", "Charizard-Mega-Y"),
            ("Floette (Mega)", "Floette-Eternal"),
            ("Indeedee ♀", "Indeedee-F"),
            ("Basculegion ♀", "Basculegion-F"),
            ("Hisuian Arcanine", "Arcanine-Hisui"),
            ("Wash Rotom", "Rotom-Wash"),
            ("Alolan Ninetales", "Ninetales-Alola"),
        ];
        for (raw, expected) in cases {
            assert_eq!(
                infovgc_species_name(raw).as_deref(),
                Some(expected),
                "raw: {raw}"
            );
        }
    }

    #[test]
    fn rejects_out_of_range_percentages() {
        let html = r#"<div class="resumen"><span class="cifra"><b>1</b>tournaments</span></div>
        <table><tbody>
        <tr><td>1</td><td></td><td>Pikachu</td><td>10</td><td>150.0</td><td>50</td><td>50</td><td>1</td></tr>
        <tr><td>2</td><td></td><td>Eevee</td><td>0</td><td>10.0</td><td>50</td><td>50</td><td>1</td></tr>
        </tbody></table>"#;
        assert!(parse_meta(html).is_err());
    }
}

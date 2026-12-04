//! Pokéos ranked archive.
//!
//! Pokéos publishes rank, moves, items, abilities and teammates for ranked
//! battles, but **not** a usage percentage per species. It is shown only when
//! the season it publishes matches the active one, and its numbers are never
//! converted into usage percentages.

use crate::adapters::HttpClient;
use crate::config;
use crate::error::AppError;
use regex::Regex;
use serde::Deserialize;
use std::sync::Arc;

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct PokeosUsageEntry {
    pub name: String,
    pub percent: f32,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct PokeosTeammate {
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Default)]
pub struct PokeosUsage {
    #[serde(default)]
    pub moves: Vec<PokeosUsageEntry>,
    #[serde(default)]
    pub items: Vec<PokeosUsageEntry>,
    #[serde(default)]
    pub abilities: Vec<PokeosUsageEntry>,
    #[serde(default)]
    pub teammates: Vec<PokeosTeammate>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct PokeosPokemonData {
    #[serde(rename = "seasonIdentifier")]
    pub season_identifier: String,
    #[serde(rename = "seasonName")]
    pub season_name: String,
    #[serde(rename = "totalEntries")]
    pub total_entries: u32,
    pub name: String,
    pub rank: u32,
    #[serde(default)]
    pub usage: PokeosUsage,
}

#[derive(Debug, Clone, Deserialize)]
struct SsrState {
    page: SsrPage,
}

#[derive(Debug, Clone, Deserialize)]
struct SsrPage {
    data: PokeosPokemonData,
}

#[derive(Clone)]
pub struct PokeosClient {
    http: Arc<HttpClient>,
}

impl PokeosClient {
    pub fn new(http: Arc<HttpClient>) -> Self {
        Self { http }
    }

    /// Highest season published in Pokéos' battle-data sitemap (`M-6`, …).
    /// One download per day; the sitemap is large, so it is never fetched per
    /// page view.
    pub async fn latest_season(&self, force: bool) -> Result<Option<String>, AppError> {
        let ttl = if force { 0 } else { config::TTL_POKEOS_SITEMAP };
        let bytes = self.http.get_cached(config::POKEOS_SITEMAP, ttl).await?;
        Ok(latest_season(&String::from_utf8_lossy(&bytes)))
    }

    /// Whether the published season matches the active one. Hidden otherwise:
    /// showing an old season as current would be a lie.
    pub fn visible_for(published: Option<&str>, active_season: &str) -> bool {
        matches!((published, season_number(active_season)), (Some(p), Some(a)) if season_number(p) == Some(a))
    }

    pub async fn pokemon(
        &self,
        season: &str,
        slug: &str,
        force: bool,
    ) -> Result<PokeosPokemonData, AppError> {
        let ttl = if force { 0 } else { config::TTL_POKEOS };
        // `season` arrives as `M-6`; the URL uses `season-m-6`.
        let season = season.trim().to_ascii_lowercase();
        let season = season
            .strip_prefix("season-")
            .unwrap_or(&season)
            .to_string();
        let slug = slug.trim().to_ascii_lowercase();
        let url = format!(
            "{}/champions/battle-data/season-{}/double/{}",
            config::POKEOS_BASE,
            season,
            slug
        );
        let bytes = self.http.get_cached(&url, ttl).await?;
        parse_pokemon(&String::from_utf8_lossy(&bytes))
    }
}

pub fn latest_season(xml: &str) -> Option<String> {
    let re = Regex::new(r"season-m-(\d+)").ok()?;
    let max = re
        .captures_iter(xml)
        .filter_map(|c| c[1].parse::<u32>().ok())
        .max()?;
    Some(format!("M-{max}"))
}

fn season_number(raw: &str) -> Option<u32> {
    let normalized = raw.trim().to_ascii_lowercase().replace("season ", "");
    normalized
        .strip_prefix("m-")
        .and_then(|n| n.parse::<u32>().ok())
}

pub fn parse_pokemon(html: &str) -> Result<PokeosPokemonData, AppError> {
    let start = html
        .find(r#"<script id="__POKEOS_SSR_STATE__" type="application/json">"#)
        .ok_or_else(|| AppError::Validation("Pokéos SSR state missing".into()))?;
    let start = start + r#"<script id="__POKEOS_SSR_STATE__" type="application/json">"#.len();
    let end = html[start..]
        .find("</script>")
        .map(|i| start + i)
        .ok_or_else(|| AppError::Validation("Pokéos SSR state is truncated".into()))?;
    let state: SsrState = serde_json::from_str(&html[start..end])?;
    Ok(state.page.data)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SITEMAP: &str = include_str!("fixtures/pokeos/pokeos-sitemap.xml");
    const SNEASLER: &str = include_str!("fixtures/pokeos/pokeos-sneasler.html");

    #[test]
    fn latest_season_is_the_highest_published() {
        assert_eq!(latest_season(SITEMAP).as_deref(), Some("M-6"));
    }

    #[test]
    fn visibility_requires_the_active_season() {
        assert!(!PokeosClient::visible_for(Some("M-6"), "M-8"));
        assert!(PokeosClient::visible_for(Some("M-8"), "M-8"));
        assert!(PokeosClient::visible_for(Some("Season M-8"), "M-8"));
        assert!(!PokeosClient::visible_for(None, "M-8"));
    }

    #[test]
    fn parses_the_ssr_state_without_inventing_usage() {
        let p = parse_pokemon(SNEASLER).unwrap();
        assert_eq!(p.name, "Sneasler");
        assert_eq!(p.rank, 1);
        assert_eq!(p.total_entries, 262);
        assert_eq!(p.season_identifier, "season-m-6");
        assert!((p.usage.moves[0].percent - 99.6).abs() < 0.01);
        assert!(p.usage.teammates.iter().any(|t| t.name == "Rillaboom"));
    }

    #[test]
    fn rejects_a_page_without_state() {
        assert!(parse_pokemon("<html></html>").is_err());
    }
}

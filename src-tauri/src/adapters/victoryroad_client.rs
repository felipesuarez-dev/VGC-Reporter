//! Victory Road (victoryroad.pro): the ruleset each official event is played
//! with. Play! Pokémon's calendar has no format field, and an event can keep
//! the previous set after the in-game switch: the 2027 Las Vegas Regional
//! (4–6 Dec 2026) used M-C although Ranked moved to M-D on 2 Dec. Dates alone
//! put it in the wrong regulation.

use crate::adapters::HttpClient;
use regex::Regex;
use std::sync::Arc;

const BASE: &str = "https://victoryroad.pro";
/// An event's ruleset never changes once announced; a day keeps it fresh for
/// late announcements without hammering a community site.
const TTL_EVENT: i64 = 24 * 60 * 60;

#[derive(Clone)]
pub struct VictoryRoadClient {
    http: Arc<HttpClient>,
}

impl VictoryRoadClient {
    pub fn new(http: Arc<HttpClient>) -> Self {
        Self { http }
    }

    /// Declared regulation code (`M-C`) of an official event, or `None` when
    /// the page is missing or does not state it. Tries each candidate slug.
    pub async fn event_regulation(&self, slugs: &[String]) -> Option<String> {
        for slug in slugs {
            let url = format!("{BASE}/{slug}/");
            match self.http.get_cached(&url, TTL_EVENT).await {
                Ok(bytes) => {
                    if let Some(code) = parse_event_regulation(&String::from_utf8_lossy(&bytes)) {
                        return Some(code);
                    }
                }
                Err(error) => tracing::debug!(%url, %error, "victory road event page unavailable"),
            }
        }
        None
    }
}

/// The event header reads "Season 2027 Season – VGC Regulation Set M-C".
pub fn parse_event_regulation(html: &str) -> Option<String> {
    static RE: once_cell::sync::Lazy<Regex> =
        once_cell::sync::Lazy::new(|| Regex::new(r"VGC\s+Regulation\s+Set\s+(M-[A-Z])\b").unwrap());
    RE.captures(html).map(|c| c[1].to_string())
}

/// Victory Road slugs for an official event URL. Regionals and Specials use
/// `<year>-<city>`; Internationals use `<year>-laic|naic|euic|ocic`, and the
/// World Championships `<year>-worlds`.
pub fn event_slugs(official_url: &str, type_code: &str, region: Option<&str>) -> Vec<String> {
    let parts: Vec<&str> = official_url
        .trim_end_matches('/')
        .rsplit('/')
        .take(2)
        .collect();
    let (Some(city), Some(year)) = (parts.first(), parts.get(1)) else {
        return Vec::new();
    };
    let mut slugs = vec![format!("{year}-{city}")];
    match type_code {
        "international" => {
            let short = match region.unwrap_or_default() {
                "latinamerica" => Some("laic"),
                "northamerica" => Some("naic"),
                "europe" => Some("euic"),
                "oceania" => Some("ocic"),
                _ => None,
            };
            if let Some(short) = short {
                slugs.insert(0, format!("{year}-{short}"));
            }
        }
        "world" => slugs.insert(0, format!("{year}-worlds")),
        _ => {}
    }
    slugs
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_declared_ruleset() {
        let html =
            "<td>Season</td><td>2027 Season – VGC Regulation Set M-C</td> despite the in-game M-D";
        assert_eq!(parse_event_regulation(html).as_deref(), Some("M-C"));
        assert_eq!(parse_event_regulation("<p>No format yet</p>"), None);
    }

    #[test]
    fn builds_slugs_for_each_event_type() {
        assert_eq!(
            event_slugs(
                "/en-us/events/regionals/2027/las-vegas",
                "regional",
                Some("northamerica")
            ),
            vec!["2027-las-vegas"]
        );
        assert_eq!(
            event_slugs(
                "/en-us/events/internationals/2027/sao-paulo",
                "international",
                Some("latinamerica")
            ),
            vec!["2027-laic", "2027-sao-paulo"]
        );
        assert_eq!(
            event_slugs("/en-us/events/worlds/2027/san-francisco/", "world", None)[0],
            "2027-worlds"
        );
    }
}

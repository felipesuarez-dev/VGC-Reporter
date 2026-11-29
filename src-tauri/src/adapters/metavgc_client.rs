//! MetaVGC.com — aggregate cores and verification.
//!
//! It is an aggregate source: its percentages come from a population that is
//! not the same as infovgc's, so it is shown side by side and never merged
//! into the usage table. Only `/cores?size=N` is used; `/cores/{slug}` answers
//! 500 and is deliberately not requested.

use crate::adapters::HttpClient;
use crate::config;
use crate::error::AppError;
use regex::Regex;
use std::sync::Arc;

#[derive(Debug, Clone, PartialEq)]
pub struct MetaVgcCore {
    pub members: Vec<String>,
    pub usage_percent: f32,
    pub win_rate: Option<f32>,
    pub score: Option<f32>,
    pub slug: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct MetaVgcPage {
    pub regulation: Option<String>,
    pub updated_at: Option<String>,
    pub cores: Vec<MetaVgcCore>,
}

#[derive(Clone)]
pub struct MetaVgcClient {
    http: Arc<HttpClient>,
}

impl MetaVgcClient {
    pub fn new(http: Arc<HttpClient>) -> Self {
        Self { http }
    }

    pub async fn cores(&self, size: u8, force: bool) -> Result<MetaVgcPage, AppError> {
        let ttl = if force { 0 } else { config::TTL_METAVGC };
        let url = format!("{}/cores?size={size}", config::METAVGC_BASE);
        let bytes = self.http.get_cached(&url, ttl).await?;
        parse_cores(&String::from_utf8_lossy(&bytes))
    }
}

pub fn parse_cores(html: &str) -> Result<MetaVgcPage, AppError> {
    let regulation = Regex::new(r"(?i)Regulation\s+(M-[A-Z])")
        .ok()
        .and_then(|re| re.captures(html))
        .map(|c| c[1].to_ascii_uppercase());
    let updated_at = Regex::new(r"Last updated on\s+([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4})")
        .ok()
        .and_then(|re| re.captures(html))
        .map(|c| c[1].to_string());

    let card = Regex::new(r#"(?s)<div class="grid grid-cols-3 gap-2">(.*?)href="/cores/([^"]+)""#)
        .map_err(|e| AppError::Internal(format!("metavgc card regex: {e}")))?;
    let member = Regex::new(r#"alt="([^"]+)""#)
        .map_err(|e| AppError::Internal(format!("metavgc member regex: {e}")))?;
    let usage = Regex::new(r"Usage</span><span[^>]*>([\d.,]+)")
        .map_err(|e| AppError::Internal(format!("metavgc usage regex: {e}")))?;
    let win = Regex::new(r"Win Rate</span>.*?([\d.,]+)<!-- -->%")
        .map_err(|e| AppError::Internal(format!("metavgc win regex: {e}")))?;
    let score = Regex::new(r"Score</span><span[^>]*>([\d.,]+)")
        .map_err(|e| AppError::Internal(format!("metavgc score regex: {e}")))?;

    let mut cores: Vec<MetaVgcCore> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    for caps in card.captures_iter(html) {
        let block = &caps[1];
        let slug = caps[2].to_string();
        if !seen.insert(slug.clone()) {
            continue;
        }
        let members: Vec<String> = member
            .captures_iter(block)
            .map(|c| c[1].to_string())
            .filter(|m| !m.trim().is_empty())
            .collect();
        if members.len() < 2 {
            continue;
        }
        let usage_percent = usage
            .captures(block)
            .and_then(|c| parse_num(&c[1]))
            .unwrap_or(0.0);
        if !(0.0..=100.0).contains(&usage_percent) {
            continue;
        }
        cores.push(MetaVgcCore {
            members,
            usage_percent,
            win_rate: win.captures(block).and_then(|c| parse_num(&c[1])),
            score: score.captures(block).and_then(|c| parse_num(&c[1])),
            slug,
        });
    }
    if cores.is_empty() {
        return Err(AppError::Validation(
            "MetaVGC cores page is empty or malformed".into(),
        ));
    }
    Ok(MetaVgcPage {
        regulation,
        updated_at,
        cores,
    })
}

fn parse_num(raw: &str) -> Option<f32> {
    raw.trim()
        .replace(',', "")
        .parse::<f32>()
        .ok()
        .filter(|v| v.is_finite())
}

#[cfg(test)]
mod tests {
    use super::*;

    const HTML: &str = include_str!("fixtures/metavgc/metavgc-cores-4.html");

    #[test]
    fn parses_cores_and_declared_regulation() {
        let page = parse_cores(HTML).unwrap();
        assert_eq!(page.regulation.as_deref(), Some("M-C"));
        assert!(page.cores.len() >= 3);
        let first = &page.cores[0];
        assert_eq!(
            first.members,
            vec!["Floette-Mega", "Incineroar", "Rillaboom", "Sneasler"]
        );
        assert!((first.usage_percent - 5.8).abs() < 0.01);
        assert_eq!(first.win_rate, Some(43.4));
        assert_eq!(first.score, Some(97.7));
        assert_eq!(
            first.slug,
            "floette-mega-vs-incineroar-vs-rillaboom-vs-sneasler"
        );
    }

    #[test]
    fn rejects_a_page_without_cards() {
        assert!(parse_cores("<html>no cores</html>").is_err());
    }
}

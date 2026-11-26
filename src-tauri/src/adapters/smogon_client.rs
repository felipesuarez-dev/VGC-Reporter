use crate::adapters::HttpClient;
use crate::config;
use crate::domain::format::Format;
use crate::error::AppError;
use crate::storage::SettingsRepo;
use chrono::{Datelike, Utc};
use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Clone)]
pub struct SmogonClient {
    http: HttpClient,
}

impl SmogonClient {
    pub fn new(http: HttpClient) -> Self {
        Self { http }
    }

    /// Legacy single-slug fetch. Kept for tests / simple call sites; prefer
    /// `fetch_chaos_for_format` which does slug + rating discovery.
    pub async fn fetch_chaos(&self, format: Format) -> Result<Option<ChaosStats>, AppError> {
        let now = Utc::now();
        let Some(slug) = format.default_smogon_slug() else {
            return Ok(None);
        };
        for months_back in 0..3 {
            let (year, month) = rewind_month(now.year(), now.month() as i32, months_back);
            let url = format!(
                "{}/{:04}-{:02}/chaos/{}-1500.json",
                config::SMOGON_STATS,
                year,
                month,
                slug
            );
            match self
                .http
                .get_json::<ChaosStats>(&url, config::TTL_SMOGON_STATS)
                .await
            {
                Ok(v) => return Ok(Some(v)),
                Err(AppError::Http(_)) => continue,
                Err(e) => return Err(e),
            }
        }
        Ok(None)
    }

    /// Discovers the real Smogon slug for the given format and returns
    /// `(slug_used, data, (year, month))`. The month is the one the snapshot
    /// actually describes, so callers can discard it when it falls outside
    /// their query window. Walks (months, slug candidates, rating ladder)
    /// and caches the winning slug in `SettingsRepo` so future calls skip
    /// the discovery loop.
    pub async fn fetch_chaos_for_format(
        &self,
        format: Format,
        settings: &SettingsRepo,
    ) -> Result<Option<(String, ChaosStats, (i32, u32))>, AppError> {
        let settings_key = format!("smogon_slug::{}", format.cache_id());
        let cached_slug = settings.get(&settings_key).ok().flatten();

        let mut candidates: Vec<String> = Vec::new();
        if let Some(s) = cached_slug {
            candidates.push(s);
        }
        if let Some(slug) = format.default_smogon_slug() {
            candidates.push(slug);
        }
        // Smogon publishes the Champions ladders as `gen9championsvgc2026reg<x>`
        // plus a `bo3` sibling, and splits best-of-three into its own ladder.
        // Probe both, and keep the legacy `gen9vgc…` spellings last as a pure
        // safety net — every one of them 404s today, which is exactly why the
        // fallback silently produced nothing before the prefix was fixed.
        if let Some(suffix) = champions_suffix(&format) {
            candidates.push(format!("gen9championsvgc2026reg{suffix}bo3"));
            candidates.push(format!("gen9vgc2026reg{suffix}"));
        }
        candidates.dedup();

        let months: Vec<(i32, u32)> = match format.anchor_month() {
            Some(anchor) => vec![anchor],
            None => {
                let now = Utc::now();
                (0..6)
                    .map(|back| {
                        let (y, m) = rewind_month(now.year(), now.month() as i32, back);
                        (y, m as u32)
                    })
                    .collect()
            }
        };

        for (year, month) in months {
            for slug in &candidates {
                for rating in format.rating_ladder() {
                    let url = format!(
                        "{}/{:04}-{:02}/chaos/{}-{}.json",
                        config::SMOGON_STATS,
                        year,
                        month,
                        slug,
                        rating
                    );
                    match self
                        .http
                        .get_json::<ChaosStats>(&url, config::TTL_SMOGON_STATS)
                        .await
                    {
                        Ok(chaos) => {
                            let _ = settings.set(&settings_key, slug);
                            tracing::debug!(
                                format = %format,
                                slug = %slug,
                                year,
                                month,
                                rating,
                                "smogon slug resolved"
                            );
                            return Ok(Some((slug.clone(), chaos, (year, month))));
                        }
                        Err(AppError::Http(_)) => continue,
                        Err(e) => return Err(e),
                    }
                }
            }
        }

        Ok(None)
    }
}

fn rewind_month(year: i32, month: i32, back: i32) -> (i32, i32) {
    let mut y = year;
    let mut m = month - back;
    while m <= 0 {
        m += 12;
        y -= 1;
    }
    (y, m)
}

#[derive(Debug, Deserialize)]
pub struct ChaosStats {
    pub data: BTreeMap<String, ChaosEntry>,
}

#[derive(Debug, Deserialize)]
pub struct ChaosEntry {
    #[serde(default)]
    pub usage: f64,
    #[serde(default, rename = "Moves")]
    pub moves: BTreeMap<String, f64>,
    #[serde(default, rename = "Items")]
    pub items: BTreeMap<String, f64>,
    #[serde(default, rename = "Abilities")]
    pub abilities: BTreeMap<String, f64>,
    #[serde(default, rename = "Teammates")]
    pub teammates: BTreeMap<String, f64>,
    #[serde(
        default,
        rename(deserialize = "Tera Types"),
        alias = "Tera",
        alias = "TeraTypes"
    )]
    pub tera_types: BTreeMap<String, f64>,
}

/// Lowercase regulation suffix used by Smogon's Champions ladder slugs
/// (`gen9championsvgc2026reg<suffix>`). `None` for non-Champions formats.
fn champions_suffix(format: &Format) -> Option<String> {
    if !format.as_str().starts_with("regulation-m-") {
        return None;
    }
    Some(format.code().to_ascii_lowercase().replace('-', ""))
}

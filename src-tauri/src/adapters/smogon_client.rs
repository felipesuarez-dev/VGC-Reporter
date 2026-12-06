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
        let base_slug = format.default_smogon_slug();
        candidates.extend(candidate_slugs(
            base_slug.as_deref(),
            champions_suffix(&format).as_deref(),
        ));
        candidates.dedup();

        let months: Vec<(i32, u32)> = match format.anchor_month() {
            Some(anchor) => vec![anchor],
            None => {
                let now = Utc::now();
                // Smogon publishes a month after it closes: the current one never
                // has stats, and its 404s (not cached) were re-probed on every load.
                let months = (1..7).map(|back| {
                    let (y, m) = rewind_month(now.year(), now.month() as i32, back);
                    (y, m as u32)
                });
                months_since(months, format.data_window().map(|(start, _)| start))
            }
        };
        if months.is_empty() {
            return Ok(None);
        }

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

/// Drops the months before the regulation started. A set that began on
/// 2026-12-02 has no ladder in July–November; probing them cost one 404 per
/// month × slug × rating on every meta load.
fn months_since(
    months: impl Iterator<Item = (i32, u32)>,
    start: Option<chrono::NaiveDate>,
) -> Vec<(i32, u32)> {
    months
        .filter(|&(year, month)| match start {
            Some(start) => (year, month) >= (start.year(), start.month()),
            None => true,
        })
        .collect()
}

/// Candidate Champions slugs, ordered from most to least likely.
///
/// Smogon publishes the Champions ladders as `gen9championsvgc{year}reg<x>`
/// plus a `bo3` sibling. The year is the SEASON year, which can differ from
/// the year a regulation starts (M-D starts Dec 2026 but lives under 2027),
/// so the neighbouring years are probed too. The legacy `gen9vgc…` spelling
/// stays last as a safety net; every one of them 404s today, which is why the
/// fallback silently produced nothing before the prefix was fixed.
fn candidate_slugs(base: Option<&str>, suffix: Option<&str>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    if let Some(base) = base {
        out.push(base.to_string());
    }
    let Some(suffix) = suffix else {
        return out;
    };
    let base_year = base
        .and_then(|slug| slug.split("vgc").nth(1))
        .and_then(|rest| rest.get(0..4))
        .and_then(|y| y.parse::<i32>().ok())
        .unwrap_or_else(|| Utc::now().year());
    for year in [base_year, base_year + 1, base_year - 1] {
        out.push(format!("gen9championsvgc{year}reg{suffix}"));
        out.push(format!("gen9championsvgc{year}reg{suffix}bo3"));
    }
    out.push(format!("gen9vgc{base_year}reg{suffix}"));
    out.dedup();
    out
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn candidates_cover_the_season_year_and_its_neighbours() {
        let out = candidate_slugs(Some("gen9championsvgc2027regmd"), Some("md"));
        assert_eq!(out[0], "gen9championsvgc2027regmd");
        assert!(out.contains(&"gen9championsvgc2027regmdbo3".to_string()));
        assert!(out.contains(&"gen9championsvgc2026regmd".to_string()));
        assert!(out.contains(&"gen9championsvgc2028regmd".to_string()));
        assert!(out.contains(&"gen9vgc2027regmd".to_string()));
        // No duplicate: the base is emitted once.
        assert_eq!(
            out.iter()
                .filter(|s| *s == "gen9championsvgc2027regmd")
                .count(),
            1
        );
    }

    #[test]
    fn a_format_without_a_suffix_only_probes_its_base_slug() {
        assert_eq!(
            candidate_slugs(Some("gen9vgc2026regi"), None),
            vec!["gen9vgc2026regi".to_string()]
        );
        assert!(candidate_slugs(None, None).is_empty());
    }

    #[test]
    fn months_before_the_regulation_start_are_not_probed() {
        let months = [(2026, 12), (2026, 11), (2026, 10)].into_iter();
        let start = chrono::NaiveDate::from_ymd_opt(2026, 12, 2);
        assert_eq!(months_since(months.clone(), start), vec![(2026, 12)]);
        assert_eq!(months_since(months, None).len(), 3);
    }
}

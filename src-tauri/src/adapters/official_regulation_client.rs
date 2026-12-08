use crate::adapters::HttpClient;
use crate::config;
use crate::domain::regulation::RegulationNewsItem;
use crate::error::AppError;
use chrono::{DateTime, NaiveDate, Utc};
use regex::Regex;
use serde::Deserialize;
use std::sync::Arc;

/// Official Pokémon Champions news index. It is a small JSON file; the
/// individual article links are relative to the same host.
const NEWS_BASE: &str = "https://champions-news.pokemon-home.com";
/// Regulation discovery parses English titles ("Regulation Set M-D"), so it
/// always reads the English feed whatever the app language is.
const NEWS_LIST: &str = "https://champions-news.pokemon-home.com/en/json/list.json";
const NEWS_HOST: &str = "https://champions-news.pokemon-home.com/en/";

/// The official news site publishes en, es, fr, it and de (no pt, no LatAm
/// split): every app language maps to one of those. Before 0.10.0 the feed
/// was always English.
pub fn news_language(app_language: &str) -> &'static str {
    match app_language
        .get(..2)
        .unwrap_or("en")
        .to_ascii_lowercase()
        .as_str()
    {
        "es" => "es",
        "fr" => "fr",
        "it" => "it",
        "de" => "de",
        _ => "en",
    }
}

#[derive(Debug, Clone, Deserialize)]
struct NewsList {
    data: Vec<NewsItem>,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct NewsItem {
    #[serde(default)]
    id: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    info_kind: i32,
    #[serde(default)]
    link: String,
    #[serde(default)]
    banner: String,
    #[serde(rename = "kindTxt", default)]
    kind_txt: String,
    #[serde(rename = "isImportant", default)]
    is_important: i32,
    #[serde(default)]
    pub_at: i64,
    #[serde(default)]
    st_at: i64,
    #[serde(rename = "infoKind", default)]
    info_kind_camel: i32,
    #[serde(rename = "pubAt", default)]
    pub_at_camel: i64,
    #[serde(rename = "stAt", default)]
    st_at_camel: i64,
}

impl NewsItem {
    fn kind(&self) -> i32 {
        if self.info_kind != 0 {
            self.info_kind
        } else {
            self.info_kind_camel
        }
    }
    fn published(&self) -> i64 {
        self.pub_at
            .max(self.pub_at_camel)
            .max(self.st_at)
            .max(self.st_at_camel)
    }
}

#[derive(Debug, Clone)]
pub struct OfficialRegulation {
    pub code: String,
    pub label: String,
    pub start_at: DateTime<Utc>,
    pub end_at: DateTime<Utc>,
    pub new_megas: Vec<String>,
    /// Species the notice says will newly appear, in publication order.
    pub new_species: Vec<String>,
    pub roster_url: Option<String>,
    /// Official "Eligible Held Items" page. It lists every legal item,
    /// including each Mega Stone, so it is authoritative once published.
    pub items_url: Option<String>,
}

#[derive(Debug, Clone)]
pub struct OfficialSeason {
    pub name: String,
    pub start_at: DateTime<Utc>,
    pub end_at: DateTime<Utc>,
    pub regulation_code: Option<String>,
    pub roster_url: Option<String>,
}

#[derive(Clone)]
pub struct OfficialRegulationClient {
    http: Arc<HttpClient>,
}

impl OfficialRegulationClient {
    pub fn new(http: Arc<HttpClient>) -> Self {
        Self { http }
    }

    /// Discover the newest official regulation and season. Each call is cheap
    /// thanks to HttpClient's SQLite cache; a forced refresh uses TTL 0.
    pub async fn discover(
        &self,
        force: bool,
    ) -> Result<(Vec<OfficialRegulation>, Option<OfficialSeason>), AppError> {
        let ttl = if force {
            0
        } else {
            config::TTL_REGULATION_OFFICIAL
        };
        let bytes = self.http.get_cached(NEWS_LIST, ttl).await?;
        let list: NewsList = serde_json::from_slice(&bytes)?;
        let host = NEWS_HOST;

        let mut regulation_candidates: Vec<_> = list
            .data
            .iter()
            .filter(|n| n.kind() == 12)
            .filter(|n| regex_code(&n.title).is_some())
            .cloned()
            .collect();
        // Newest first: a freshly announced set may be a preview whose full
        // details are not published yet, so the one in force has to win.
        regulation_candidates.sort_by_key(|n| std::cmp::Reverse(n.published()));
        regulation_candidates.truncate(3);
        let latest_season = list
            .data
            .iter()
            .filter(|n| n.kind() == 11)
            .filter(|n| regex_season(&n.title).is_some())
            .max_by_key(|n| n.published())
            .cloned();

        let now = Utc::now();
        let mut regulations: Vec<OfficialRegulation> = Vec::new();
        for item in regulation_candidates {
            let url = absolute(host, &item.link);
            let html = match self.http.get_cached(&url, ttl).await {
                Ok(html) => html,
                Err(error) => {
                    tracing::warn!(url = %url, error = ?error, "official regulation article unavailable");
                    continue;
                }
            };
            let text = String::from_utf8_lossy(&html);
            match parse_regulation(&text) {
                Ok(parsed) => {
                    let in_force = parsed.start_at <= now && now < parsed.end_at;
                    regulations.push(parsed);
                    if in_force {
                        break;
                    }
                }
                Err(error) => {
                    tracing::warn!(url = %url, error = ?error, "official regulation article could not be parsed");
                }
            }
        }
        // Every recent regulation stays in the catalog: the one in force and
        // the announced one, which the UI can show as upcoming before it
        // starts. Newest first.
        regulations.sort_by_key(|reg| std::cmp::Reverse(reg.start_at));
        let season = match latest_season {
            Some(item) => {
                let url = absolute(host, &item.link);
                let html = self.http.get_cached(&url, ttl).await?;
                let text = String::from_utf8_lossy(&html);
                Some(parse_season(&text)?)
            }
            None => None,
        };
        Ok((regulations, season))
    }

    /// Official news feed used by the Dashboard regulation view. The list is
    /// chronological and capped so the UI does not render the entire archive.
    pub async fn news(
        &self,
        force: bool,
        app_language: &str,
    ) -> Result<Vec<RegulationNewsItem>, AppError> {
        let ttl = if force {
            0
        } else {
            config::TTL_REGULATION_OFFICIAL
        };
        let lang = news_language(app_language);
        let host = format!("{NEWS_BASE}/{lang}/");
        let bytes = match self
            .http
            .get_cached(&format!("{host}json/list.json"), ttl)
            .await
        {
            Ok(bytes) => bytes,
            Err(error) if lang != "en" => {
                tracing::warn!(%error, lang, "official news unavailable in this language; using English");
                return Box::pin(self.news(force, "en")).await;
            }
            Err(error) => return Err(error),
        };
        let list: NewsList = serde_json::from_slice(&bytes)?;
        let mut out: Vec<RegulationNewsItem> = list
            .data
            .into_iter()
            .filter(|n| !n.title.trim().is_empty() && !n.link.trim().is_empty())
            .map(|item| to_news_item(&host, item))
            .collect();
        out.sort_by(|a, b| b.published_at.cmp(&a.published_at));
        out.truncate(30);
        Ok(out)
    }

    pub async fn roster(&self, url: &str, force: bool) -> Result<Vec<String>, AppError> {
        let ttl = if force {
            0
        } else {
            config::TTL_REGULATION_OFFICIAL
        };
        let bytes = self.http.get_cached(url, ttl).await?;
        let text = String::from_utf8_lossy(&bytes);
        parse_roster(&text)
    }

    pub async fn items(&self, url: &str, force: bool) -> Result<Vec<String>, AppError> {
        let ttl = if force {
            0
        } else {
            config::TTL_REGULATION_OFFICIAL
        };
        let bytes = self.http.get_cached(url, ttl).await?;
        let text = String::from_utf8_lossy(&bytes);
        parse_items(&text)
    }
}

fn to_news_item(host: &str, item: NewsItem) -> RegulationNewsItem {
    let published_at = DateTime::from_timestamp(item.published(), 0).map(|d| d.to_rfc3339());
    RegulationNewsItem {
        id: if item.id.trim().is_empty() {
            item.link.clone()
        } else {
            item.id
        },
        title: item.title.trim().to_string(),
        url: absolute(host, &item.link),
        category: if item.kind_txt.trim().is_empty() {
            "News".into()
        } else {
            item.kind_txt.trim().to_string()
        },
        published_at,
        banner_url: if item.banner.trim().is_empty() {
            None
        } else {
            Some(absolute(host, &item.banner))
        },
        important: item.is_important != 0,
    }
}

fn absolute(host: &str, link: &str) -> String {
    if link.starts_with("http") {
        link.to_string()
    } else {
        format!("{host}{}", link.trim_start_matches('/'))
    }
}

fn regex_code(title: &str) -> Option<String> {
    let re = Regex::new(r"(?i)Regulation Set (M-[A-Z])").ok()?;
    re.captures(title).map(|c| c[1].to_string())
}

fn regex_season(title: &str) -> Option<String> {
    let re = Regex::new(r"(?i)Season (M-\d+)").ok()?;
    re.captures(title).map(|c| c[1].to_string())
}

fn parse_regulation(html: &str) -> Result<OfficialRegulation, AppError> {
    let code = regex_code(html)
        .ok_or_else(|| AppError::Validation("official regulation code missing".into()))?;
    let label = format!("Regulation {code}");
    let (start_at, end_at) = parse_dates(html)?;
    let new_megas = parse_new_megas(html);
    let new_species = parse_new_species(html);
    // A freshly announced set may be a preview without the eligible roster
    // link yet; that must not be an error.
    let roster_url = parse_roster_url(html);
    let items_url = parse_items_url(html);
    Ok(OfficialRegulation {
        code,
        label,
        start_at,
        end_at,
        new_megas,
        new_species,
        roster_url,
        items_url,
    })
}

fn parse_season(html: &str) -> Result<OfficialSeason, AppError> {
    let re = Regex::new(r"(?i)Season (M-\d+)").ok().unwrap();
    let name = re
        .captures(html)
        .map(|c| c[1].to_string())
        .ok_or_else(|| AppError::Validation("official season name missing".into()))?;
    let (start_at, end_at) = parse_dates(html)?;
    let regulation_code = Regex::new(r"(?i)Regulation Set (M-[A-Z])")
        .ok()
        .and_then(|re| re.captures(html))
        .map(|c| c[1].to_string());
    let roster_url = parse_roster_url(html);
    Ok(OfficialSeason {
        name,
        start_at,
        end_at,
        regulation_code,
        roster_url,
    })
}

fn parse_dates(html: &str) -> Result<(DateTime<Utc>, DateTime<Utc>), AppError> {
    let re = Regex::new(
        r"(?i)(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4}),?\s+at\s+(\d{2}):(\d{2})\s+UTC",
    )
    .map_err(|e| AppError::Internal(e.to_string()))?;
    let mut dates = Vec::new();
    for c in re.captures_iter(html) {
        let month = match &c[1].to_ascii_lowercase()[..] {
            "january" => 1,
            "february" => 2,
            "march" => 3,
            "april" => 4,
            "may" => 5,
            "june" => 6,
            "july" => 7,
            "august" => 8,
            "september" => 9,
            "october" => 10,
            "november" => 11,
            "december" => 12,
            _ => continue,
        };
        let day: u32 = c[2].parse().unwrap_or(0);
        let year: i32 = c[3].parse().unwrap_or(0);
        let hour: u32 = c[4].parse().unwrap_or(0);
        let minute: u32 = c[5].parse().unwrap_or(0);
        if let Some(date) = NaiveDate::from_ymd_opt(year, month, day) {
            if let Some(dt) = date.and_hms_opt(hour, minute, 0) {
                dates.push(dt.and_utc());
            }
        }
        if dates.len() == 2 {
            break;
        }
    }
    if dates.len() < 2 {
        return Err(AppError::Validation(
            "official date range could not be parsed".into(),
        ));
    }
    Ok((dates[0], dates[1]))
}

/// Extracts the Mega Evolutions named in an official regulation notice.
///
/// The notice mixes real names (`Mega Heatran`) with prose such as “Mega
/// Evolution only one time per battle” or “Mega Evolutions newly allowed…”. A
/// greedy `*` around the species token used to swallow those sentences and the
/// UI listed them as if they were new Megas. The species pattern is now one
/// token plus an optional X/Y/Z form, and common prose phrases are rejected.
fn parse_new_megas(html: &str) -> Vec<String> {
    let re = Regex::new(r"(?i)Mega\s+[A-Z][A-Za-z'’.\-]*(?:\s+(?-i:[XYZ])\b)?")
        .ok()
        .unwrap();
    let mut out: Vec<String> = re
        .find_iter(html)
        .map(|m| m.as_str().split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|m| !is_mega_prose(m))
        .collect();
    out.sort();
    out.dedup();
    out
}

fn is_mega_prose(value: &str) -> bool {
    let normalized = value
        .trim()
        .trim_end_matches(['.', ',', ';', ':'])
        .to_ascii_lowercase();
    matches!(
        normalized.as_str(),
        "mega evolution"
            | "mega evolutions"
            | "mega evolve"
            | "mega evolves"
            | "mega evolving"
            | "mega stone"
            | "mega stones"
            | "mega energy"
            | "mega ring"
            | "mega bracelet"
            | "mega keystone"
            | "mega kick"
            | "mega punch"
            | "mega drain"
            | "mega horn"
    )
}

/// Species announced for a set whose official roster is not published yet.
/// The notice lists them after “newly appear … include the following”; this
/// parser keeps the catalog dynamic instead of hardcoding each new set.
fn parse_new_species(html: &str) -> Vec<String> {
    let lower = html.to_ascii_lowercase();
    let Some(intro) = lower.find("newly appear") else {
        return Vec::new();
    };
    let rest = &html[intro..];
    let lower_rest = &lower[intro..];
    let start = lower_rest
        .find("include the following")
        .map(|at| at + "include the following".len())
        .unwrap_or(0);
    let section = &rest[start..];
    let lower_section = section.to_ascii_lowercase();
    let end = ["<h1", "<h2", "<h3", "<h4", "</article"]
        .iter()
        .filter_map(|tag| lower_section.find(tag))
        .min()
        .unwrap_or(section.len().min(4000));
    let tag = Regex::new(r"(?i)<[^>]+>").unwrap();
    let text = tag.replace_all(&section[..end], "\n");
    let mut out: Vec<String> = Vec::new();
    for line in text.lines() {
        for candidate in line.split([',', ';']) {
            if let Some(name) = clean_new_species(candidate) {
                if !out
                    .iter()
                    .any(|existing| existing.eq_ignore_ascii_case(&name))
                {
                    out.push(name);
                }
            }
        }
    }
    out
}

fn clean_new_species(value: &str) -> Option<String> {
    let mut value = value.trim();
    value = value.trim_start_matches(['•', '*', '·']).trim();
    if let Some(rest) = value.strip_prefix("- ") {
        value = rest.trim();
    }
    value = value
        .split(['—', '–'])
        .next()
        .unwrap_or(value)
        .split(" (")
        .next()
        .unwrap_or(value)
        .trim();
    let value = value
        .trim_matches(|c| matches!(c, '.' | ',' | ';' | ':'))
        .trim();
    if value.is_empty() || value.len() > 40 {
        return None;
    }
    let words = value.split_whitespace().count();
    if words == 0 || words > 3 {
        return None;
    }
    let lower = value.to_ascii_lowercase();
    if lower.starts_with("mega ")
        || [
            "include",
            "following",
            "regulation",
            "pokemon",
            "pokémon",
            "ranked",
            "battle",
            "details",
            "note",
            "date",
            "mechanic",
            "eligible",
        ]
        .iter()
        .any(|word| lower.contains(word))
    {
        return None;
    }
    if !value
        .chars()
        .next()
        .map(|first| first.is_alphabetic())
        .unwrap_or(false)
    {
        return None;
    }
    if !value.chars().all(|c| {
        c.is_alphabetic()
            || c.is_ascii_digit()
            || matches!(c, ' ' | '-' | '\'' | '’' | '.' | ':' | '♀' | '♂')
    }) {
        return None;
    }
    Some(value.to_string())
}

fn parse_roster_url(html: &str) -> Option<String> {
    let re =
        Regex::new(r#"href="(https://web-view\.app\.pokemonchampions\.jp/[^"]*pokemon\.html)""#)
            .ok()?;
    re.captures(html).map(|c| c[1].to_string())
}

fn parse_items_url(html: &str) -> Option<String> {
    let re = Regex::new(r#"href="(https://web-view\.app\.pokemonchampions\.jp/[^"]*item\.html)""#)
        .ok()?;
    re.captures(html).map(|c| c[1].to_string())
}

/// Reads the official "Eligible Held Items" page (`<p>・Choice Scarf</p>`).
fn parse_items(html: &str) -> Result<Vec<String>, AppError> {
    let re =
        Regex::new(r"<p>\s*・\s*([^<]+?)\s*</p>").map_err(|e| AppError::Internal(e.to_string()))?;
    let mut names: Vec<String> = re
        .captures_iter(html)
        .map(|c| c[1].replace('’', "'"))
        .filter(|name| !name.is_empty())
        .collect();
    names.sort();
    names.dedup();
    if names.is_empty() {
        return Err(AppError::Validation(
            "official eligible items page is empty or malformed".into(),
        ));
    }
    Ok(names)
}

/// Form suffixes produced by [`official_to_showdown`]. A roster entry
/// `Base-Suffix` with one of these is the same species as `Base` for the
/// "what is new in this set" diff.
const OFFICIAL_FORM_SUFFIXES: &[&str] = &[
    "Alola",
    "Galar",
    "Hisui",
    "Paldea-Combat",
    "Paldea-Blaze",
    "Paldea-Aqua",
    "Heat",
    "Wash",
    "Frost",
    "Fan",
    "Mow",
    "F",
    "Small",
    "Large",
    "Super",
    "Midnight",
    "Dusk",
    "Low-Key",
    "Droopy",
    "Stretchy",
    "Bond",
];

pub fn is_official_form_suffix(form: &str) -> bool {
    OFFICIAL_FORM_SUFFIXES
        .iter()
        .any(|suffix| suffix.eq_ignore_ascii_case(form))
}

/// Translates an official roster name (`Raichu (Alolan Form)`, `Rotom (Heat
/// Rotom)`) to the Showdown display name the rest of the app uses
/// (`Raichu-Alola`, `Rotom-Heat`). Without this the sprites, the pokédex
/// lookup and the new-species diff all miss every regional or alternate form.
pub fn official_to_showdown(name: &str) -> String {
    let name = name.trim();
    let Some(open) = name.find(" (") else {
        return name.to_string();
    };
    let base = name[..open].trim();
    let inner = name[open + 2..].trim_end_matches(')').trim();
    let paldea = |breed: &str| format!("{base}-Paldea-{breed}");
    let form = match inner {
        i if i.starts_with("Paldean Form (Combat") => return paldea("Combat"),
        i if i.starts_with("Paldean Form (Blaze") => return paldea("Blaze"),
        i if i.starts_with("Paldean Form (Aqua") => return paldea("Aqua"),
        "Alolan Form" => "Alola",
        "Galarian Form" => "Galar",
        "Hisuian Form" => "Hisui",
        "Female" => "F",
        "Small Variety" => "Small",
        "Large Variety" => "Large",
        "Jumbo Variety" => "Super",
        "Midnight Form" => "Midnight",
        "Dusk Form" => "Dusk",
        "Low Key Form" => "Low-Key",
        "Droopy Form" => "Droopy",
        "Stretchy Form" => "Stretchy",
        "Battle Bond" => "Bond",
        "Male" | "Medium Variety" | "Midday Form" | "Amped Form" | "Curly Form" => {
            return base.to_string()
        }
        i if i == base => return base.to_string(),
        i if i.ends_with(base) => {
            // `Rotom (Heat Rotom)` → `Rotom-Heat`.
            let form = i[..i.len() - base.len()].trim();
            return format!("{base}-{form}");
        }
        _ => {
            tracing::debug!(name, "unknown official form; using the base species");
            return base.to_string();
        }
    };
    format!("{base}-{form}")
}

fn parse_roster(html: &str) -> Result<Vec<String>, AppError> {
    let re = Regex::new(r#"\["\d{4}-\d{3}",\s*\d+,\s*"([^"]+)"\]"#)
        .map_err(|e| AppError::Internal(e.to_string()))?;
    let mut names: Vec<String> = re
        .captures_iter(html)
        .map(|c| official_to_showdown(&c[1]))
        .collect();
    names.sort();
    names.dedup();
    if names.is_empty() {
        return Err(AppError::Validation(
            "official eligible roster is empty or malformed".into(),
        ));
    }
    Ok(names)
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOTICE: &str = r#"
      <h1>Regulation Set M-C</h1>
      Wednesday, September 9, 2026, at 02:00 UTC to Wednesday, December 2, 2026, at 01:59 UTC
      <h4> Mega Absol Z<br/> Mega Salamence<br/> Mega Garchomp Z<br/> Mega Lucario Z<br/> Mega Golisopod<br/> Mega Baxcalibur</h4>
      <a href="https://web-view.app.pokemonchampions.jp/battle/pages/events/rs1/en/pokemon.html">Eligible</a>
    "#;

    #[test]
    fn parses_notice_dates_megas_and_roster_link() {
        let r = parse_regulation(NOTICE).unwrap();
        assert_eq!(r.code, "M-C");
        assert_eq!(r.start_at.to_rfc3339(), "2026-09-09T02:00:00+00:00");
        assert_eq!(r.end_at.to_rfc3339(), "2026-12-02T01:59:00+00:00");
        assert!(r.new_megas.iter().any(|m| m == "Mega Salamence"));
        assert_eq!(
            r.roster_url.as_deref(),
            Some(
                "https://web-view.app.pokemonchampions.jp/battle/pages/events/rs1/en/pokemon.html"
            )
        );
    }

    #[test]
    fn parses_a_preview_without_the_roster_link() {
        // M-D was announced as a preview: duration published, roster and full
        // details promised "at a later date". That must parse, not fail.
        let html = r#"
          <div class="article-title">Regulation Set M-D</div>
          <h1>Regulation Set M-D Duration</h1>
          Wednesday, December 2, 2026, at 02:00 UTC to Wednesday, March 3, 2027, at 01:59 UTC
          <h4>Note: Full details of this regulation set will be announced at a later date.</h4>
        "#;
        let regulation = parse_regulation(html).expect("preview article parses");
        assert_eq!(regulation.code, "M-D");
        assert_eq!(regulation.roster_url, None);
        assert_eq!(
            regulation.start_at.to_rfc3339(),
            "2026-12-02T02:00:00+00:00"
        );
        assert_eq!(regulation.end_at.to_rfc3339(), "2027-03-03T01:59:00+00:00");
    }

    #[test]
    fn parses_m_d_megas_without_mixing_in_prose() {
        let html = r#"
          <div class="article-title">Regulation Set M-D</div>
          <h1>Regulation Set M-D Duration</h1>
          Wednesday, December 2, 2026, at 02:00 UTC to Wednesday, March 3, 2027, at 01:59 UTC
          <h2>Eligible Pokémon</h2>
          Pokémon that will newly appear in Regulation Set M-D include the following.
          • Heatran
          • Dondozo
          • Tatsugiri
          <h2>Mechanics</h2>
          Certain Pokémon can Mega Evolve if they’re holding a Mega Stone.
          You can use Mega Evolution only one time per battle.
          Mega Evolutions newly allowed under Regulation Set M-D include the following.
          • Mega Heatran
          • Mega Tatsugiri
        "#;
        let regulation = parse_regulation(html).unwrap();
        assert_eq!(regulation.new_megas, vec!["Mega Heatran", "Mega Tatsugiri"]);
        assert_eq!(
            regulation.new_species,
            vec!["Heatran", "Dondozo", "Tatsugiri"]
        );
    }

    #[test]
    fn parses_mega_forms_and_ignores_prose_anywhere() {
        let html = r#"
          <p>You can use Mega Evolution only one time per battle.</p>
          <p>Mega Evolutions newly allowed include the following.</p>
          <ul><li>Mega Charizard X</li><li>Mega Mewtwo Y</li></ul>
        "#;
        assert_eq!(
            parse_new_megas(html),
            vec!["Mega Charizard X", "Mega Mewtwo Y"]
        );
    }

    #[test]
    fn parses_roster_array() {
        let html = r#"const pokemons = [["0003-000",1,"Venusaur"],["0025-000",1,"Pikachu"]];"#;
        let names = parse_roster(html).unwrap();
        assert_eq!(names, vec!["Pikachu", "Venusaur"]);
    }

    #[test]
    fn rejects_an_empty_roster() {
        assert!(parse_roster("<html></html>").is_err());
    }

    #[test]
    fn roster_names_are_translated_to_showdown_forms() {
        let html = r#"[["0026-001",1,"Raichu (Alolan Form)"],["0128-001",1,"Tauros (Paldean Form (Combat Breed))"],["0479-001",1,"Rotom (Heat Rotom)"],["0479-000",1,"Rotom (Rotom)"],["0678-000",1,"Meowstic (Male)"],["0678-001",1,"Meowstic (Female)"],["0711-003",1,"Gourgeist (Jumbo Variety)"],["0849-001",1,"Toxtricity (Low Key Form)"],["0978-001",1,"Tatsugiri (Droopy Form)"],["0978-000",1,"Tatsugiri (Curly Form)"],["0658-001",1,"Greninja (Battle Bond)"],["0485-000",1,"Heatran"]]"#;
        let names = parse_roster(html).unwrap();
        for expected in [
            "Raichu-Alola",
            "Tauros-Paldea-Combat",
            "Rotom-Heat",
            "Rotom",
            "Meowstic",
            "Meowstic-F",
            "Gourgeist-Super",
            "Toxtricity-Low-Key",
            "Tatsugiri-Droopy",
            "Tatsugiri",
            "Greninja-Bond",
            "Heatran",
        ] {
            assert!(
                names.iter().any(|n| n == expected),
                "missing {expected}: {names:?}"
            );
        }
        assert!(!names.iter().any(|n| n.contains('(')));
    }

    #[test]
    fn unknown_official_forms_fall_back_to_the_base_species() {
        assert_eq!(official_to_showdown("Floette (Eternal Flower)"), "Floette");
        assert_eq!(official_to_showdown("Porygon-Z"), "Porygon-Z");
    }

    #[test]
    fn parses_the_official_items_page() {
        let html = "<div class=\"grid\"><p>・Choice Scarf</p><p>・King’s Rock</p><p>・Heatranite</p><p>・Charizardite X</p></div>";
        assert_eq!(
            parse_items(html).unwrap(),
            vec![
                "Charizardite X",
                "Choice Scarf",
                "Heatranite",
                "King's Rock"
            ]
        );
        assert!(parse_items("<html></html>").is_err());
    }

    #[test]
    fn finds_the_items_link_in_the_notice() {
        let html = r#"<a href="https://web-view.app.pokemonchampions.jp/battle/pages/events/rs2/en/item.html">Eligible Held Items</a>"#;
        assert_eq!(
            parse_items_url(html).as_deref(),
            Some("https://web-view.app.pokemonchampions.jp/battle/pages/events/rs2/en/item.html")
        );
    }

    const NEWS_JSON: &str = r#"{
      "data": [
        {
          "id": "867",
          "title": "Ranked Battles Season M-8 Underway!",
          "infoKind": 11,
          "kindTxt": "Ranked Battles",
          "link": "page/867.html",
          "banner": "page/banner/2_1790323887_12691793402681.jpg",
          "isImportant": 0,
          "stAt": 1793764800,
          "pubAt": 1793764815
        }
      ]
    }"#;

    #[test]
    fn news_follow_the_app_language() {
        assert_eq!(news_language("es-419"), "es");
        assert_eq!(news_language("es"), "es");
        assert_eq!(news_language("fr"), "fr");
        assert_eq!(news_language("pt"), "en");
        assert_eq!(news_language(""), "en");
    }

    #[test]
    fn maps_the_official_news_feed() {
        let list: NewsList = serde_json::from_str(NEWS_JSON).unwrap();
        let item = to_news_item(NEWS_HOST, list.data[0].clone());
        assert_eq!(item.id, "867");
        assert_eq!(item.category, "Ranked Battles");
        assert_eq!(
            item.url,
            "https://champions-news.pokemon-home.com/en/page/867.html"
        );
        assert_eq!(
            item.published_at.as_deref(),
            Some("2026-11-04T04:00:15+00:00")
        );
        assert!(item
            .banner_url
            .unwrap()
            .starts_with("https://champions-news.pokemon-home.com/en/page/banner/"));
        assert!(!item.important);
    }
}

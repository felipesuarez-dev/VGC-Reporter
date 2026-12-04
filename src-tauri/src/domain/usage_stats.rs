use crate::domain::format::Format;
use crate::domain::source_stats::{SourceId, SourceProvenance};
use crate::domain::tier::Tier;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct UsageEntry {
    pub name: String,
    pub usage_percent: f32,
    pub count: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct TeammateUsage {
    pub name: String,
    pub usage_percent: f32,
    pub count: u32,
    pub sprite_url: String,
    #[serde(default)]
    pub sprite_fallback_url: Option<String>,
    #[serde(default)]
    pub home_sprite_url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct MovesetUsage {
    pub moves: Vec<String>,
    pub count: u32,
    pub usage_percent: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct PokemonUsage {
    pub species: String,
    pub usage_percent: f32,
    pub count: u32,
    /// Sets (deck entries) observed for this species — the base B denominator
    /// of every per-species list below. Optional in TS so legacy fixtures and
    /// cached payloads without it keep deserializing.
    #[serde(default)]
    #[ts(optional, as = "Option<u32>")]
    pub sets: u32,
    pub top_items: Vec<UsageEntry>,
    pub top_moves: Vec<UsageEntry>,
    pub top_abilities: Vec<UsageEntry>,
    #[serde(default)]
    pub top_tera: Vec<UsageEntry>,
    pub top_teammates: Vec<TeammateUsage>,
    #[serde(default)]
    pub top_natures: Vec<UsageEntry>,
    #[serde(default)]
    pub common_movesets: Vec<MovesetUsage>,
    pub sprite_url: String,
    #[serde(default)]
    pub sprite_fallback_url: Option<String>,
    #[serde(default)]
    pub home_sprite_url: Option<String>,
    /// Win rate across every team that ran this species, 0..100. `None` when
    /// no contributing source published match records.
    #[serde(default)]
    pub win_rate: Option<f32>,
    /// Share of this species' teams that reached top cut, 0..100.
    #[serde(default)]
    pub top_cut_rate: Option<f32>,
    /// Our composite ranking score. Not a 0-100 rating: it is normalised
    /// against the strongest values in the same snapshot.
    #[serde(default)]
    pub meta_score: Option<f32>,
    #[serde(default)]
    pub tier: Option<Tier>,
    /// How many sources reported this species at all. Low values mean the
    /// numbers rest on a single upstream opinion.
    #[serde(default)]
    pub sources_covering: u8,
}

/// One core (a group of 2–6 species played together) as published by a
/// source. `score` is MetaVGC's own tier score; it is kept separate from our
/// usage percentages on purpose.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoreUsage {
    pub members: Vec<String>,
    pub teams: u32,
    pub usage_percent: f32,
    #[serde(default)]
    pub win_rate: Option<f32>,
    #[serde(default)]
    pub top8: Option<u32>,
    #[serde(default)]
    pub score: Option<f32>,
}

/// One source's own, unmerged view. The UI shows these side by side so two
/// populations are never silently averaged.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct SourceView {
    pub provenance: SourceProvenance,
    pub usage: Vec<PokemonUsage>,
    #[serde(default)]
    pub cores: Vec<CoreUsage>,
}

/// Real dates the displayed data covers, taken from the sources themselves
/// (never from the query window).
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct AnalyzedRange {
    pub from: String,
    pub to: String,
}

/// Everything the Meta page needs in one call: the merged snapshot plus one
/// `SourceView` per provider that answered, and the real analyzed range.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct MetaOverview {
    pub snapshot: MetaSnapshot,
    pub sources: Vec<SourceView>,
    #[serde(default)]
    pub analyzed: Option<AnalyzedRange>,
    pub generated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct MoveUsage {
    pub name: String,
    pub usage_percent: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct TeraUsage {
    pub tera_type: String,
    pub usage_percent: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct MetaSnapshot {
    pub format: Format,
    pub generated_at: DateTime<Utc>,
    pub source: String,
    pub tournaments_used: u32,
    /// Real teams analysed (Labmaus + Limitless + Champteams). Ladder data
    /// (Smogon) never counts as teams.
    pub teams_analyzed: u32,
    /// The team source with the largest sample behind this snapshot. `None`
    /// when no source published real teams (e.g. Smogon-only).
    #[serde(default)]
    pub primary_source: Option<SourceId>,
    pub pokemon: Vec<PokemonUsage>,
    pub top_items: Vec<UsageEntry>,
    pub top_moves: Vec<UsageEntry>,
    #[serde(default)]
    pub top_abilities: Vec<UsageEntry>,
    #[serde(default)]
    pub top_tera: Vec<UsageEntry>,
    #[serde(default)]
    pub from_date: Option<String>,
    #[serde(default)]
    pub to_date: Option<String>,
    /// One entry per source that contributed, with the regulation each one
    /// claims it is describing and its share of the merged result.
    #[serde(default)]
    pub sources: Vec<SourceProvenance>,
}

impl MetaSnapshot {
    pub fn empty(format: Format) -> Self {
        Self {
            format,
            generated_at: Utc::now(),
            source: "no data".into(),
            tournaments_used: 0,
            teams_analyzed: 0,
            primary_source: None,
            pokemon: Vec::new(),
            top_items: Vec::new(),
            top_moves: Vec::new(),
            top_abilities: Vec::new(),
            top_tera: Vec::new(),
            from_date: None,
            to_date: None,
            sources: Vec::new(),
        }
    }
}

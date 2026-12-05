use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct TrendingPokemon {
    pub species: String,
    pub sprite_url: String,
    #[serde(default)]
    pub sprite_fallback_url: Option<String>,
    #[serde(default)]
    pub home_sprite_url: Option<String>,
    pub change_percentage: f32,
    pub day1_percentage: f32,
    pub day2_percentage: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct TrendingReport {
    pub rising: Vec<TrendingPokemon>,
    pub falling: Vec<TrendingPokemon>,
    #[serde(default)]
    pub from_date: Option<String>,
    #[serde(default)]
    pub to_date: Option<String>,
    #[serde(default)]
    pub window_days: u32,
}

impl TrendingReport {
    pub fn empty() -> Self {
        Self {
            rising: Vec::new(),
            falling: Vec::new(),
            from_date: None,
            to_date: None,
            window_days: 0,
        }
    }
}

/// Usage of one species across consecutive weekly windows of a regulation,
/// merged from every source (not just one ladder).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct WeeklyUsageTrend {
    pub species: String,
    /// Usage % per week, oldest first; `None` when the week had too few teams.
    pub series: Vec<Option<f32>>,
    /// Last reliable week minus the first reliable week, in points.
    pub change: f32,
    /// Last reliable week minus the one before it, in points.
    pub momentum: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct WeeklyWindow {
    pub from: String,
    pub to: String,
    pub teams: u32,
    /// Fewer teams than the minimum: its numbers are shown but not trusted.
    pub insufficient: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct WeeklyTrends {
    pub weeks: Vec<WeeklyWindow>,
    pub rising: Vec<WeeklyUsageTrend>,
    pub falling: Vec<WeeklyUsageTrend>,
}

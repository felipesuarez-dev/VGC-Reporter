use crate::domain::format::Format;
use crate::domain::source_stats::SourceId;
use crate::domain::usage_stats::{MetaOverview, MetaSnapshot};
use crate::domain::WeeklyTrends;
use crate::error::AppError;
use crate::services::date_window::optional_range;
use crate::state::AppState;
use tauri::State;

/// `source` restricts the snapshot to one provider; `None` merges them all.
/// `from`/`to` are optional ISO dates. When omitted, the backend uses the
/// active season window, so older clients cannot silently aggregate every
/// season of a regulation.
#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub async fn get_meta_stats(
    state: State<'_, AppState>,
    format: Format,
    tournament_count: Option<u32>,
    source: Option<SourceId>,
    from: Option<String>,
    to: Option<String>,
) -> Result<MetaSnapshot, AppError> {
    let count = tournament_count.map(|n| n as usize);
    let range = optional_range(from, to)?;
    state.meta.get_meta(format, count, source, range).await
}

/// One call for the Meta page: merged snapshot plus one unmerged view per
/// source (usage and cores), with the real analyzed date range.
#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub async fn get_meta_overview(
    state: State<'_, AppState>,
    format: Format,
    tournament_count: Option<u32>,
    source: Option<SourceId>,
    from: Option<String>,
    to: Option<String>,
) -> Result<MetaOverview, AppError> {
    let count = tournament_count.map(|n| n as usize);
    let range = optional_range(from, to)?;
    state.meta.overview(format, count, source, range).await
}

/// Week-over-week usage movers of a regulation, all sources merged.
#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub async fn get_meta_trends(
    state: State<'_, AppState>,
    format: Format,
    weeks: Option<u32>,
) -> Result<WeeklyTrends, AppError> {
    let weeks = weeks.unwrap_or(6).clamp(2, 13) as usize;
    state.meta.weekly_trends(format, weeks).await
}

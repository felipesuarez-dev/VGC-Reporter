use crate::domain::team::Team;
use crate::error::AppError;
use crate::services::regulations::{rules_for_code, Violation};
use crate::services::showdown_text;
use crate::state::AppState;
use tauri::State;

#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub fn save_team(state: State<'_, AppState>, team: Team) -> Result<i64, AppError> {
    state.teams.save(&team)
}

#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub fn list_teams(state: State<'_, AppState>) -> Result<Vec<Team>, AppError> {
    state.teams.list()
}

#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub fn get_team(state: State<'_, AppState>, id: i64) -> Result<Team, AppError> {
    state.teams.get(id)
}

#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub fn delete_team(state: State<'_, AppState>, id: i64) -> Result<(), AppError> {
    state.teams.delete(id)
}

#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub fn set_team_favorite(
    state: State<'_, AppState>,
    id: i64,
    favorite: bool,
) -> Result<(), AppError> {
    state.teams.set_favorite(id, favorite)
}

#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub fn import_showdown_text(text: String) -> Result<Team, AppError> {
    showdown_text::parse_team(&text)
}

#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub fn export_team_to_showdown(team: Team) -> Result<String, AppError> {
    Ok(showdown_text::format_team(&team))
}

#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub fn validate_team(team: Team, regulation: String) -> Result<Vec<Violation>, AppError> {
    let rules = rules_for_code(&regulation)
        .ok_or_else(|| AppError::Validation(format!("Unknown regulation: {regulation}")))?;
    Ok(rules.validate_team(&team))
}

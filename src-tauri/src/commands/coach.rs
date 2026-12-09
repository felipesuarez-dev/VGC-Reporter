use crate::domain::coach::{CoachConversation, CoachConversationDetail, CoachModel, CoachStatus};
use crate::error::AppError;
use crate::state::AppState;
use serde_json::Value;
use tauri::{AppHandle, State};

#[tauri::command]
pub fn coach_status(state: State<'_, AppState>) -> Result<CoachStatus, AppError> {
    Ok(state.coach.status())
}

#[tauri::command]
pub async fn coach_set_key(
    state: State<'_, AppState>,
    provider_id: String,
    key: String,
) -> Result<CoachStatus, AppError> {
    state.coach.set_key(&provider_id, &key).await
}

#[tauri::command]
pub fn coach_set_provider(
    state: State<'_, AppState>,
    provider_id: String,
) -> Result<CoachStatus, AppError> {
    state.coach.set_provider(&provider_id)
}

#[tauri::command]
pub fn coach_delete_key(
    state: State<'_, AppState>,
    provider_id: String,
) -> Result<CoachStatus, AppError> {
    state.coach.delete_key(&provider_id)
}

#[tauri::command]
pub async fn coach_models(state: State<'_, AppState>) -> Result<Vec<CoachModel>, AppError> {
    state.coach.models().await
}

#[tauri::command]
pub async fn coach_usage(state: State<'_, AppState>) -> Result<Option<String>, AppError> {
    state.coach.usage().await
}

#[tauri::command]
pub fn coach_set_preference(
    state: State<'_, AppState>,
    model: String,
    effort: Option<String>,
) -> Result<CoachStatus, AppError> {
    state.coach.set_preference(&model, effort.as_deref())
}

#[tauri::command]
pub fn coach_list_conversations(
    state: State<'_, AppState>,
) -> Result<Vec<CoachConversation>, AppError> {
    state.coach.list()
}

#[tauri::command]
pub fn coach_create_conversation(
    state: State<'_, AppState>,
    team_json: Option<String>,
) -> Result<CoachConversation, AppError> {
    state.coach.create(team_json)
}

#[tauri::command]
pub fn coach_rename_conversation(
    state: State<'_, AppState>,
    id: String,
    title: String,
) -> Result<CoachConversation, AppError> {
    state.coach.rename(&id, &title)
}

#[tauri::command]
pub fn coach_delete_conversation(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    state.coach.delete(&id)
}

#[tauri::command]
pub fn coach_get_conversation(
    state: State<'_, AppState>,
    id: String,
) -> Result<Option<CoachConversationDetail>, AppError> {
    state.coach.get(&id)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn coach_send(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    content: String,
    model: String,
    effort: Option<String>,
    mode: Option<String>,
    language: Option<String>,
) -> Result<(), AppError> {
    state
        .coach
        .send(app, id, content, model, effort, mode, language)
        .await
}

#[tauri::command]
pub async fn coach_truncate(
    state: State<'_, AppState>,
    id: String,
    message_id: i64,
) -> Result<(), AppError> {
    state.coach.truncate_from(&id, message_id).await
}

#[tauri::command]
pub async fn coach_abort(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    state.coach.abort(&id).await;
    Ok(())
}

#[tauri::command]
pub async fn coach_tool_result(
    state: State<'_, AppState>,
    call_id: String,
    result: Value,
) -> Result<(), AppError> {
    state.coach.tool_result(call_id, result).await
}

/// Stores the team a conversation works on, so reopening it brings it back.
#[tauri::command]
#[tracing::instrument(skip_all, err(Debug))]
pub fn coach_set_conversation_team(
    state: State<'_, AppState>,
    id: String,
    team_json: String,
) -> Result<(), AppError> {
    state.coach.set_team(&id, &team_json)
}

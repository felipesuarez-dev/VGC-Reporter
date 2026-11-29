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
    key: String,
) -> Result<CoachStatus, AppError> {
    state.coach.set_key(&key).await
}

#[tauri::command]
pub fn coach_delete_key(state: State<'_, AppState>) -> Result<CoachStatus, AppError> {
    state.coach.delete_key()
}

#[tauri::command]
pub async fn coach_models(state: State<'_, AppState>) -> Result<Vec<CoachModel>, AppError> {
    state.coach.models().await
}

#[tauri::command]
pub async fn coach_usage(state: State<'_, AppState>) -> Result<String, AppError> {
    state.coach.usage().await
}

#[tauri::command]
pub fn coach_set_preference(
    state: State<'_, AppState>,
    model: String,
    effort: Option<String>,
) -> Result<CoachStatus, AppError> {
    state
        .settings
        .set(crate::config::SETTING_COACH_MODEL, &model)?;
    match effort.as_deref() {
        Some(effort) if !effort.trim().is_empty() => {
            state
                .settings
                .set(crate::config::SETTING_COACH_EFFORT, effort)?;
        }
        _ => {
            let _ = state.settings.set(crate::config::SETTING_COACH_EFFORT, "");
        }
    }
    Ok(state.coach.status())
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
pub async fn coach_send(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    content: String,
    model: String,
    effort: Option<String>,
) -> Result<(), AppError> {
    state.coach.send(app, id, content, model, effort).await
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

use crate::config;
use crate::domain::coach::CoachProviderInfo;
use crate::domain::coach::{
    CoachConversation, CoachConversationDetail, CoachDelta, CoachDone, CoachError, CoachModel,
    CoachStatus, CoachStep, CoachToolCall,
};
use crate::domain::format::Format;
use crate::error::AppError;
use crate::services::coach_provider::{self, ProviderConfig, PRESETS};
use crate::services::coach_secret::SecretVault;
use crate::services::open_code_go::{ChatMessage, OpenCodeGoClient, StreamEvent, ToolCall};
use crate::storage::{CoachRepo, SettingsRepo};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{mpsc, oneshot, Mutex};

const SYSTEM_PROMPT: &str = include_str!("../../prompts/coach/system.md");
const PLAN_PROMPT: &str = include_str!("../../prompts/coach/plan.md");
const BUILD_PROMPT: &str = include_str!("../../prompts/coach/build.md");

fn coach_system_prompt(mode: &str, language: &str) -> String {
    let mode_prompt = if mode == "build" {
        BUILD_PROMPT
    } else {
        PLAN_PROMPT
    };
    format!(
        "{SYSTEM_PROMPT}\n\n{mode_prompt}\n\n{}",
        language_prompt(language)
    )
}

/// The app's language decides the answer's language and the names in it.
/// Before 0.9.5 the user had to ask for Spanish names, and the model's own
/// translations were wrong (Grassy Glide as "Golpe Hierba").
fn language_prompt(language: &str) -> String {
    let lower = language.to_ascii_lowercase();
    let name = match lower.get(..2).unwrap_or("es") {
        // 0.10.0: LatAm is the default Spanish; the names in `sheet` follow it.
        "es" if lower.starts_with("es-419") || lower.starts_with("es-mx") => {
            "español latinoamericano"
        }
        "en" => "inglés (English)",
        "fr" => "francés (français)",
        "it" => "italiano",
        "pt" => "portugués (português)",
        _ => "español",
    };
    format!(
        "## Idioma\n\nLa app está en **{name}**. Responde siempre en {name}, salvo que el \
         usuario pida otro idioma explícitamente. Los nombres de movimientos, habilidades, \
         objetos, naturalezas y tipos van en {name} con el nombre oficial de los juegos: \
         cópialos de `sheet` (en `update_team`) o de `team_sheet`; nunca los traduzcas tú. \
         Las herramientas reciben siempre los nombres en inglés."
    )
}
/// Tool rounds before the Coach is asked to answer with what it has. A build
/// in Execute mode (rules, meta, sets, update_team, validate, fix) used up the
/// old limit of 8 and ended in an error with no answer at all.
const MAX_TOOL_ROUNDS: usize = 20;
/// Sent (not stored) with the last round, which offers no tools.
const FINAL_ROUND_NUDGE: &str = "Ya no quedan herramientas en este turno. Responde ahora al usuario con lo que obtuviste: qué quedó hecho, qué falta y por qué (cita las violaciones o errores concretos), y cómo seguir.";
/// Shown when a model ends a turn with no visible text, so the user never gets a blank reply.
const EMPTY_ANSWER_FALLBACK: &str = "_(El modelo terminó sin escribir una respuesta. Revisa los pasos de herramientas de arriba y escribe «continúa», o prueba con otro modelo.)_";

/// `(conversation_id, sender)` for a frontend tool awaiting its result.
type PendingTool = (String, oneshot::Sender<Value>);

#[derive(Clone)]
pub struct CoachService {
    repo: Arc<CoachRepo>,
    vault: Arc<SecretVault>,
    client: OpenCodeGoClient,
    settings: Arc<SettingsRepo>,
    aborts: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    pending_tools: Arc<Mutex<HashMap<String, PendingTool>>>,
}

impl CoachService {
    pub fn new(
        repo: CoachRepo,
        vault: SecretVault,
        settings: Arc<SettingsRepo>,
    ) -> Result<Self, AppError> {
        Ok(Self {
            repo: Arc::new(repo),
            vault: Arc::new(vault),
            client: OpenCodeGoClient::new()?,
            settings,
            aborts: Arc::new(Mutex::new(HashMap::new())),
            pending_tools: Arc::new(Mutex::new(HashMap::new())),
        })
    }

    pub fn provider(&self) -> Result<ProviderConfig, AppError> {
        coach_provider::active(&self.settings)
    }

    fn env_allowed(&self, provider_id: &str) -> bool {
        !matches!(
            self.settings
                .get(&format!("coach_env_disabled::{provider_id}"))
                .ok()
                .flatten()
                .as_deref(),
            Some("1")
        )
    }

    fn key_for(&self, provider_id: &str) -> Result<Option<String>, AppError> {
        if let Some(key) = self.vault.get(provider_id)? {
            return Ok(Some(key));
        }
        if !self.env_allowed(provider_id) {
            return Ok(None);
        }
        Ok(coach_provider::env_key(provider_id))
    }

    fn provider_status(&self, provider_id: &str) -> (bool, String) {
        if let Ok((Some(_), store)) = self.vault.read(provider_id) {
            return (true, store.into());
        }
        if self.env_allowed(provider_id) && coach_provider::env_key(provider_id).is_some() {
            return (true, "env".into());
        }
        (false, "none".into())
    }

    pub fn status(&self) -> CoachStatus {
        let provider = self
            .provider()
            .unwrap_or_else(|_| ProviderConfig::from_preset(coach_provider::default_preset()));
        let (has_key, key_store) = self.provider_status(&provider.id);
        let custom_base = self
            .settings
            .get(config::SETTING_COACH_BASE_URL)
            .ok()
            .flatten()
            .unwrap_or_default();
        let providers = PRESETS
            .iter()
            .map(|preset| {
                let (connected, _) = self.provider_status(preset.id);
                let base_url = if preset.custom {
                    custom_base.clone()
                } else {
                    preset.base_url.to_string()
                };
                let models_url = if preset.custom {
                    if base_url.is_empty() {
                        String::new()
                    } else {
                        format!("{}/models", base_url.trim_end_matches('/'))
                    }
                } else {
                    preset.models_url.to_string()
                };
                CoachProviderInfo {
                    id: preset.id.to_string(),
                    name: preset.name.to_string(),
                    base_url,
                    models_url,
                    usage_url: preset.usage_url.map(str::to_string),
                    custom: preset.custom,
                    connected,
                }
            })
            .collect();

        CoachStatus {
            has_key,
            key_store,
            provider: provider.id,
            provider_name: provider.name,
            providers,
            model: self
                .settings
                .get(config::SETTING_COACH_MODEL)
                .ok()
                .flatten(),
            effort: self
                .settings
                .get(config::SETTING_COACH_EFFORT)
                .ok()
                .flatten(),
            usage: None,
        }
    }

    pub fn get_key(&self) -> Result<Option<String>, AppError> {
        let provider = self.provider()?;
        self.key_for(&provider.id)
    }

    pub async fn models(&self) -> Result<Vec<CoachModel>, AppError> {
        let provider = self.provider()?;
        let key = self.key_for(&provider.id)?;
        self.client.models(&provider, key.as_deref()).await
    }

    pub async fn usage(&self) -> Result<Option<String>, AppError> {
        let provider = self.provider()?;
        let key = self.key_for(&provider.id)?.ok_or_else(|| {
            AppError::Validation(format!("Falta la API key de {}.", provider.name))
        })?;
        self.client.usage(&provider, &key).await
    }

    fn provider_pref_key(provider_id: &str, field: &str) -> String {
        format!("coach_{field}::{provider_id}")
    }

    /// Mirrors the active model/effort under the current provider so switching
    /// away and back restores the same choice instead of resetting to the
    /// first model in the catalog.
    fn save_active_preferences(&self) -> Result<(), AppError> {
        let provider_id = self
            .settings
            .get(config::SETTING_COACH_PROVIDER)?
            .unwrap_or_default();
        if provider_id.is_empty() {
            return Ok(());
        }
        if let Some(model) = self.settings.get(config::SETTING_COACH_MODEL)? {
            let _ = self
                .settings
                .set(&Self::provider_pref_key(&provider_id, "model"), &model);
        }
        if let Some(effort) = self.settings.get(config::SETTING_COACH_EFFORT)? {
            let _ = self
                .settings
                .set(&Self::provider_pref_key(&provider_id, "effort"), &effort);
        }
        Ok(())
    }

    fn load_provider_preferences(&self, provider_id: &str) -> Result<(), AppError> {
        let model = self
            .settings
            .get(&Self::provider_pref_key(provider_id, "model"))?
            .unwrap_or_default();
        let effort = self
            .settings
            .get(&Self::provider_pref_key(provider_id, "effort"))?
            .unwrap_or_default();
        self.settings.set(config::SETTING_COACH_MODEL, &model)?;
        self.settings.set(config::SETTING_COACH_EFFORT, &effort)?;
        Ok(())
    }

    fn switch_provider(&self, provider_id: &str) -> Result<(), AppError> {
        let previous = self
            .settings
            .get(config::SETTING_COACH_PROVIDER)?
            .unwrap_or_default();
        if previous == provider_id {
            return Ok(());
        }
        self.save_active_preferences()?;
        self.load_provider_preferences(provider_id)?;
        self.settings
            .set(config::SETTING_COACH_PROVIDER, provider_id)?;
        Ok(())
    }

    pub fn active_provider_id(&self) -> Result<String, AppError> {
        Ok(self.provider()?.id)
    }

    pub fn set_preference(
        &self,
        model: &str,
        effort: Option<&str>,
    ) -> Result<CoachStatus, AppError> {
        let provider_id = self.active_provider_id()?;
        self.settings.set(config::SETTING_COACH_MODEL, model)?;
        let _ = self
            .settings
            .set(&Self::provider_pref_key(&provider_id, "model"), model);
        match effort.filter(|value| !value.trim().is_empty()) {
            Some(effort) => {
                self.settings.set(config::SETTING_COACH_EFFORT, effort)?;
                let _ = self
                    .settings
                    .set(&Self::provider_pref_key(&provider_id, "effort"), effort);
            }
            None => {
                let _ = self.settings.set(config::SETTING_COACH_EFFORT, "");
                let _ = self
                    .settings
                    .set(&Self::provider_pref_key(&provider_id, "effort"), "");
            }
        }
        Ok(self.status())
    }

    pub async fn set_key(&self, provider_id: &str, key: &str) -> Result<CoachStatus, AppError> {
        let trimmed = key.trim();
        if trimmed.is_empty() {
            return Err(AppError::Validation("La API key está vacía.".into()));
        }
        let preset = coach_provider::find(provider_id)
            .ok_or_else(|| AppError::Validation("Proveedor desconocido.".into()))?;
        let provider = coach_provider::resolve(&self.settings, preset)?;
        // OpenCode Go has a dedicated subscription check. For the rest,
        // `/models` is the cheapest way to reject an invalid key.
        if provider.usage_url.is_some() {
            let _ = self.client.usage(&provider, trimmed).await?;
        } else {
            let models = self.client.models(&provider, Some(trimmed)).await?;
            if models.is_empty() {
                return Err(AppError::Validation(format!(
                    "{} no devolvió modelos para esta API key.",
                    provider.name
                )));
            }
        }
        self.vault.set(provider_id, trimmed)?;
        // Saving a key explicitly re-enables the provider even if the user had
        // previously removed the development environment fallback.
        let _ = self
            .settings
            .set(&format!("coach_env_disabled::{provider_id}"), "0");
        self.switch_provider(provider_id)?;
        Ok(self.status())
    }

    pub fn set_provider(&self, provider_id: &str) -> Result<CoachStatus, AppError> {
        coach_provider::find(provider_id)
            .ok_or_else(|| AppError::Validation("Proveedor desconocido.".into()))?;
        self.switch_provider(provider_id)?;
        Ok(self.status())
    }

    pub fn delete_key(&self, provider_id: &str) -> Result<CoachStatus, AppError> {
        coach_provider::find(provider_id)
            .ok_or_else(|| AppError::Validation("Proveedor desconocido.".into()))?;
        self.vault.delete(provider_id)?;
        if self.vault.get(provider_id)?.is_some() {
            return Err(AppError::Internal(
                "No se pudo eliminar la clave del almacenamiento seguro.".into(),
            ));
        }
        // A development environment variable would otherwise keep the provider
        // connected and make the delete button look broken. Deleting the key is
        // an explicit opt-out until the user saves a key again.
        let _ = self
            .settings
            .set(&format!("coach_env_disabled::{provider_id}"), "1");
        Ok(self.status())
    }

    pub fn list(&self) -> Result<Vec<CoachConversation>, AppError> {
        self.repo.list()
    }

    /// 0.10.0: before, a conversation kept only the team it started with
    /// (usually empty), so reopening it lost the team the Coach had built.
    pub fn set_team(&self, id: &str, team_json: &str) -> Result<(), AppError> {
        serde_json::from_str::<crate::domain::team::Team>(team_json)
            .map_err(|error| AppError::Validation(format!("invalid team: {error}")))?;
        self.repo.set_team(id, team_json)
    }

    pub fn create(&self, team_json: Option<String>) -> Result<CoachConversation, AppError> {
        let model = self
            .settings
            .get(config::SETTING_COACH_MODEL)
            .ok()
            .flatten()
            .unwrap_or_default();
        let effort = self
            .settings
            .get(config::SETTING_COACH_EFFORT)
            .ok()
            .flatten();
        self.repo
            .create(&model, effort.as_deref(), team_json.as_deref())
    }

    pub fn rename(&self, id: &str, title: &str) -> Result<CoachConversation, AppError> {
        self.repo.rename(id, title)
    }

    pub fn delete(&self, id: &str) -> Result<(), AppError> {
        self.repo.delete(id)
    }

    pub fn get(&self, id: &str) -> Result<Option<CoachConversationDetail>, AppError> {
        self.repo.get(id)
    }

    pub async fn abort(&self, id: &str) {
        if let Some(flag) = self.aborts.lock().await.get(id) {
            flag.store(true, Ordering::Relaxed);
        }
        self.cancel_pending_tools(id).await;
    }

    /// Releases every frontend tool waiting on this conversation. Without this
    /// the old run stays blocked for up to 90 s and can keep streaming into a
    /// conversation while a new run is already active, interleaving the two
    /// answers.
    async fn cancel_pending_tools(&self, conversation_id: &str) {
        let mut pending = self.pending_tools.lock().await;
        let call_ids: Vec<String> = pending
            .iter()
            .filter(|(_, (conversation, _))| conversation == conversation_id)
            .map(|(call_id, _)| call_id.clone())
            .collect();
        for call_id in call_ids {
            if let Some((_, sender)) = pending.remove(&call_id) {
                let _ = sender.send(json!({ "error": "generation cancelled" }));
            }
        }
    }

    /// Stops any running answer and drops `message_id` and everything after
    /// it, so the user can resend an edited version of that prompt.
    pub async fn truncate_from(&self, id: &str, message_id: i64) -> Result<(), AppError> {
        self.abort(id).await;
        self.repo.truncate_from(id, message_id)?;
        Ok(())
    }

    pub async fn tool_result(&self, call_id: String, result: Value) -> Result<(), AppError> {
        let sender = self.pending_tools.lock().await.remove(&call_id);
        sender
            .ok_or_else(|| AppError::NotFound(format!("tool call {call_id}")))?
            .1
            .send(result)
            .map_err(|_| AppError::Internal("tool call receiver dropped".into()))
    }

    #[allow(clippy::too_many_arguments)]
    #[allow(clippy::too_many_arguments)]
    pub async fn send(
        &self,
        app: AppHandle,
        id: String,
        content: String,
        model: String,
        effort: Option<String>,
        mode: Option<String>,
        language: Option<String>,
    ) -> Result<(), AppError> {
        let language = language.unwrap_or_else(|| "es".into());
        let mode = match mode.as_deref() {
            Some("build") => "build".to_string(),
            _ => "plan".to_string(),
        };
        // Never run two generations for the same conversation. The previous
        // run may be blocked on a frontend tool; cancel those waiters too.
        self.abort(&id).await;
        let detail = self
            .repo
            .get(&id)?
            .ok_or_else(|| AppError::NotFound(format!("conversation {id}")))?;
        let provider = self.provider()?;
        let key = self.key_for(&provider.id)?.ok_or_else(|| {
            AppError::Validation(format!("Falta la API key de {}.", provider.name))
        })?;
        let team_json = detail.conversation.team_json.clone();
        self.repo
            .update_settings(&id, &model, effort.as_deref(), team_json.as_deref())?;
        self.repo
            .append(&id, "user", &content, None, None, None, None, None)?;

        let mut messages = vec![ChatMessage {
            role: "system".into(),
            content: coach_system_prompt(&mode, &language),
            reasoning: None,
            tool_calls: None,
            tool_call_id: None,
            name: None,
        }];
        for message in self.repo.get(&id)?.unwrap_or(detail).messages {
            if message.role == "system" {
                continue;
            }
            let tool_calls = message
                .tool_calls_json
                .as_deref()
                .and_then(|raw| serde_json::from_str::<Vec<ToolCall>>(raw).ok());
            messages.push(ChatMessage {
                role: message.role,
                content: message.content,
                reasoning: message.reasoning,
                tool_calls,
                tool_call_id: message.tool_call_id,
                name: message.name,
            });
        }

        let messages = normalize_history(messages);
        let service = self.clone();
        tokio::spawn(async move {
            service
                .run(app, id, provider, key, model, effort, mode, messages)
                .await;
        });
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    async fn run(
        &self,
        app: AppHandle,
        id: String,
        provider: ProviderConfig,
        key: String,
        model: String,
        effort: Option<String>,
        mode: String,
        mut messages: Vec<ChatMessage>,
    ) {
        let abort = Arc::new(AtomicBool::new(false));
        self.aborts.lock().await.insert(id.clone(), abort.clone());
        for round in 0..=MAX_TOOL_ROUNDS {
            // Last round: no tools offered, so the model must answer.
            let final_round = round == MAX_TOOL_ROUNDS;
            if abort.load(Ordering::Relaxed) {
                emit_error(&app, &id, "Generación detenida.".into());
                return;
            }
            let round_started = std::time::Instant::now();
            let (tx, mut rx) = mpsc::channel(64);
            let client = self.client.clone();
            let provider = provider.clone();
            let key = key.clone();
            let id_for_stream = id.clone();
            let model_stream = model.clone();
            let effort_stream = effort.clone();
            let mut messages_stream = messages.clone();
            if final_round {
                // Without this the model kept "planning" its next tool call in
                // the reasoning and returned an empty answer (0.9.2, Nemotron).
                messages_stream.push(ChatMessage {
                    role: "user".into(),
                    content: FINAL_ROUND_NUDGE.into(),
                    reasoning: None,
                    tool_calls: None,
                    tool_call_id: None,
                    name: None,
                });
            }
            let abort_stream = abort.clone();
            let tools = tools_json(&mode);
            let handle = tokio::spawn(async move {
                client
                    .chat_stream(
                        &provider,
                        &key,
                        &id_for_stream,
                        &model_stream,
                        effort_stream.as_deref(),
                        &messages_stream,
                        (!final_round).then_some(&tools),
                        abort_stream,
                        tx,
                    )
                    .await
            });

            while let Some(event) = rx.recv().await {
                match event {
                    StreamEvent::Content(text) => {
                        let _ = app.emit(
                            "coach:delta",
                            CoachDelta {
                                conversation_id: id.clone(),
                                kind: "content".into(),
                                text,
                            },
                        );
                    }
                    StreamEvent::Reasoning(text) => {
                        let _ = app.emit(
                            "coach:delta",
                            CoachDelta {
                                conversation_id: id.clone(),
                                kind: "reasoning".into(),
                                text,
                            },
                        );
                    }
                    StreamEvent::ToolCall(_) | StreamEvent::Usage(_) => {}
                    StreamEvent::Error(message) => {
                        emit_error(&app, &id, message);
                    }
                }
            }
            let result = match handle.await {
                Ok(Ok(result)) => result,
                Ok(Err(error)) => {
                    emit_error(&app, &id, error.to_string());
                    return;
                }
                Err(error) => {
                    emit_error(&app, &id, error.to_string());
                    return;
                }
            };
            if abort.load(Ordering::Relaxed) {
                return;
            }
            if result.tool_calls.is_empty() || final_round {
                let mut result = result;
                if result.content.trim().is_empty() {
                    result.content = EMPTY_ANSWER_FALLBACK.into();
                    let _ = app.emit(
                        "coach:delta",
                        CoachDelta {
                            conversation_id: id.clone(),
                            kind: "content".into(),
                            text: EMPTY_ANSWER_FALLBACK.into(),
                        },
                    );
                }
                if result.truncated {
                    let note = "

_(La respuesta se cortó en el límite de tokens del modelo. Escribe «continúa» para seguir.)_";
                    result.content.push_str(note);
                    let _ = app.emit(
                        "coach:delta",
                        CoachDelta {
                            conversation_id: id.clone(),
                            kind: "content".into(),
                            text: note.into(),
                        },
                    );
                }
                let usage = enrich_usage(
                    result.usage.as_deref(),
                    round_started.elapsed().as_millis() as u64,
                );
                let message = self.repo.append(
                    &id,
                    "assistant",
                    &result.content,
                    if result.reasoning.is_empty() {
                        None
                    } else {
                        Some(&result.reasoning)
                    },
                    None,
                    None,
                    None,
                    usage.as_deref(),
                );
                match message {
                    Ok(message) => {
                        let _ = app.emit(
                            "coach:done",
                            CoachDone {
                                conversation_id: id.clone(),
                                message_id: message.id,
                                usage: usage.clone(),
                            },
                        );
                    }
                    Err(error) => {
                        emit_error(&app, &id, error.to_string());
                    }
                }
                return;
            }

            let calls_json = serde_json::to_string(&result.tool_calls).unwrap_or_default();
            let assistant = ChatMessage {
                role: "assistant".into(),
                content: result.content,
                reasoning: None,
                tool_calls: Some(result.tool_calls.clone()),
                tool_call_id: None,
                name: None,
            };
            messages.push(assistant);
            let _ = self.repo.append(
                &id,
                "assistant",
                "",
                None,
                Some(&calls_json),
                None,
                None,
                None,
            );
            for call in result.tool_calls {
                let output = self.execute_tool(&app, &id, &call).await;
                let text = output.to_string();
                let _ = self.repo.append(
                    &id,
                    "tool",
                    &text,
                    None,
                    None,
                    Some(&call.id),
                    Some(&call.function.name),
                    None,
                );
                messages.push(ChatMessage {
                    role: "tool".into(),
                    content: text,
                    reasoning: None,
                    tool_calls: None,
                    tool_call_id: Some(call.id),
                    name: Some(call.function.name),
                });
            }
        }
        // Unreachable: the final round is offered no tools and always returns.
    }

    async fn execute_tool(&self, app: &AppHandle, conversation_id: &str, call: &ToolCall) -> Value {
        let args: Value =
            serde_json::from_str(&call.function.arguments).unwrap_or_else(|_| json!({}));
        let step = |status: &str| {
            let _ = app.emit(
                "coach:step",
                CoachStep {
                    conversation_id: conversation_id.to_string(),
                    id: call.id.clone(),
                    name: call.function.name.clone(),
                    arguments: call.function.arguments.clone(),
                    status: status.into(),
                },
            );
        };
        step("running");
        let result = self
            .execute_rust_tool(app, &call.function.name, &args)
            .await;
        let value = match result {
            Some(value) => value,
            None => self.request_frontend_tool(app, conversation_id, call).await,
        };
        step(if value.get("error").is_some() {
            "error"
        } else {
            "done"
        });
        value
    }

    async fn execute_rust_tool(&self, app: &AppHandle, name: &str, args: &Value) -> Option<Value> {
        let state = app.state::<crate::state::AppState>();
        let format = args
            .get("format")
            .and_then(Value::as_str)
            .map(Format::new)
            .unwrap_or_else(|| {
                state
                    .regulations
                    .active_id()
                    .map(Format::new)
                    .unwrap_or_else(Format::mc)
            });
        match name {
            "get_format_state" => {
                let infos = state.regulations.infos();
                Some(json!({
                    "active": state.regulations.active_id(),
                    "regulations": infos,
                }))
            }
            "get_meta_usage" => {
                // `top` is how many species, not how many tournaments.
                let top = args.get("top").and_then(Value::as_u64).unwrap_or(40) as usize;
                match state.meta.get_meta(format, None, None, None).await {
                    Ok(mut snapshot) => {
                        snapshot.pokemon.truncate(top);
                        Some(json!(snapshot))
                    }
                    Err(error) => Some(json!({ "error": error.to_string() })),
                }
            }
            "get_meta_trends" => {
                let weeks = args
                    .get("weeks")
                    .and_then(Value::as_u64)
                    .unwrap_or(6)
                    .clamp(2, 13) as usize;
                match state.meta.weekly_trends(format, weeks).await {
                    Ok(trends) => Some(json!(trends)),
                    Err(error) => Some(json!({ "error": error.to_string() })),
                }
            }
            "get_cores" => {
                let size = args.get("size").and_then(Value::as_u64).unwrap_or(3) as usize;
                match state.meta.overview(format, None, None, None).await {
                    Ok(overview) => {
                        let cores: Vec<_> = overview
                            .sources
                            .into_iter()
                            .flat_map(|view| {
                                view.cores.into_iter().map(move |core| {
                                    json!({
                                        "source": view.provenance.source,
                                        "members": core.members,
                                        "teams": core.teams,
                                        "usage_percent": core.usage_percent,
                                        "win_rate": core.win_rate,
                                        "top8": core.top8,
                                        "score": core.score,
                                    })
                                })
                            })
                            .filter(|core| {
                                core["members"]
                                    .as_array()
                                    .map(|members| members.len() == size)
                                    .unwrap_or(false)
                            })
                            .take(30)
                            .collect();
                        Some(json!({ "size": size, "cores": cores }))
                    }
                    Err(error) => Some(json!({ "error": error.to_string() })),
                }
            }
            "get_species" => {
                let query = args.get("species").and_then(Value::as_str).unwrap_or("");
                let key = crate::adapters::sprite_resolver::canonical_id(query);
                let all = state.pokedex.all().await.ok()?;
                let found = all.into_iter().find(|pokemon| {
                    pokemon.id == key
                        || crate::adapters::sprite_resolver::canonical_id(&pokemon.name) == key
                });
                Some(
                    found
                        .map(|p| json!(p))
                        .unwrap_or_else(|| json!({ "error": "not found" })),
                )
            }
            "get_sets" => {
                let species = args.get("species").and_then(Value::as_str).unwrap_or("");
                match state.sets.get_bundle(species).await {
                    Ok(bundle) => Some(json!(bundle)),
                    Err(error) => Some(json!({ "error": error.to_string() })),
                }
            }
            "get_top_teams" => {
                let limit = args.get("limit").and_then(Value::as_u64).unwrap_or(20) as usize;
                match state
                    .top_teams
                    .get_top_teams_report(format, limit, None, None)
                    .await
                {
                    Ok(report) => Some(json!(report)),
                    Err(error) => Some(json!({ "error": error.to_string() })),
                }
            }
            "list_teams" => match state.teams.list() {
                Ok(teams) => Some(json!(teams)),
                Err(error) => Some(json!({ "error": error.to_string() })),
            },
            "get_team" => {
                let id = args.get("id").and_then(Value::as_i64);
                match id {
                    Some(id) => match state.teams.get(id) {
                        Ok(team) => Some(json!(team)),
                        Err(error) => Some(json!({ "error": error.to_string() })),
                    },
                    None => Some(json!({ "error": "missing id" })),
                }
            }
            "validate_team" => {
                let Some(team) = args
                    .get("team")
                    .and_then(|value| team_from_tool_args(value, format.clone()))
                else {
                    return Some(json!({
                        "error": "invalid team payload: send team.members as a list of {species, item, ability, nature, moves, stat_points}"
                    }));
                };
                match crate::services::regulations::rules_for_code(format.cache_id()) {
                    Some(rules) => Some(json!({ "violations": rules.validate_team(&team) })),
                    None => Some(json!({ "error": "unknown regulation" })),
                }
            }
            _ => None,
        }
    }

    async fn request_frontend_tool(
        &self,
        app: &AppHandle,
        conversation_id: &str,
        call: &ToolCall,
    ) -> Value {
        let (tx, rx) = oneshot::channel();
        self.pending_tools
            .lock()
            .await
            .insert(call.id.clone(), (conversation_id.to_string(), tx));
        let _ = app.emit(
            "coach:tool",
            CoachToolCall {
                id: call.id.clone(),
                name: call.function.name.clone(),
                arguments: call.function.arguments.clone(),
            },
        );
        match tokio::time::timeout(std::time::Duration::from_secs(90), rx).await {
            Ok(Ok(value)) => value,
            Ok(Err(_)) => json!({ "error": "tool bridge closed" }),
            Err(_) => json!({ "error": "tool timeout" }),
        }
    }
}

fn tools_json(mode: &str) -> Value {
    let mut out = vec![
        tool(
            "get_format_state",
            "Current regulation, season, dates and roster status.",
            json!({}),
        ),
        tool(
            "get_meta_usage",
            "Usage, win rate, Top 8 and teams by source.",
            json!({
                "format": { "type": "string", "description": "Regulation id, e.g. regulation-m-c" },
                "top": { "type": "integer", "description": "How many species (default 40)" }
            }),
        ),
        tool(
            "get_meta_trends",
            "Week-over-week usage movers of the regulation (all sources merged): rising and falling species with their weekly series. Weeks with too few teams are gaps.",
            json!({
                "format": { "type": "string", "description": "Regulation id; defaults to the one in force" },
                "weeks": { "type": "integer", "description": "How many weeks back (2-13, default 6)" }
            }),
        ),
        tool(
            "get_cores",
            "Published cores of a given size.",
            json!({
                "format": { "type": "string" },
                "size": { "type": "integer", "description": "2 to 6" }
            }),
        ),
        tool(
            "get_species",
            "Types, base stats and abilities of a species.",
            json!({
                "species": { "type": "string" }
            }),
        ),
        tool(
            "get_sets",
            "Published sets for a species.",
            json!({
                "species": { "type": "string" }
            }),
        ),
        tool(
            "get_top_teams",
            "Recent top teams with members and sets.",
            json!({
                "format": { "type": "string" },
                "limit": { "type": "integer" }
            }),
        ),
        tool("list_teams", "Saved teams.", json!({})),
        tool(
            "get_team",
            "One saved team by id.",
            json!({
                "id": { "type": "integer" }
            }),
        ),
        tool(
            "validate_team",
            "Legality errors for a team (empty list = legal): the same checks as the team builder's Legality tab. Same member shape as update_team.",
            json!({
                "format": { "type": "string", "description": "Regulation id; defaults to the one in force." },
                "team": team_schema()
            }),
        ),
        tool(
            "team_sheet",
            "The team written in the app's language with official names (moves, abilities, items, natures, types). Copy these names in your answer instead of translating them yourself.",
            json!({ "team": team_schema() }),
        ),
        tool(
            "damage_calc",
            "Damage roll range (% of the defender's HP), KO class (guaranteed/possible/none) and move priority at level 50 with Champions stat points.",
            json!({
                "attacker": member_schema(),
                "defender": member_schema(),
                "move": { "type": "string", "description": "English move name" }
            }),
        ),
        tool(
            "speed_tiers",
            "Speed stat range (min, neutral max, max) of each species at level 50.",
            json!({
                "species": { "type": "array", "items": { "type": "string" } }
            }),
        ),
        tool(
            "audit_team",
            "Roles a team covers (speed control, Fake Out, redirection, Intimidate...) and the ones it lacks.",
            json!({ "team": team_schema() }),
        ),
        tool(
            "matchup",
            "Full matchup of two teams: every pairing's best damage both ways, KO class and turn order, plus the bring-4 and the two leads.",
            json!({
                "our_team": team_schema(),
                "rival_team": team_schema()
            }),
        ),
        tool(
            "threats",
            "The team against the most used Pokémon of the regulation (their most common sets): which threats hit hardest and which have no answer.",
            json!({
                "team": team_schema(),
                "format": { "type": "string", "description": "Regulation id; defaults to the one in force" },
                "top": { "type": "integer", "description": "How many meta species (default 12)" }
            }),
        ),
        tool(
            "counters",
            "Meta Pokémon that beat a given species, ranked by damage dealt to it, damage taken and speed.",
            json!({
                "species": { "type": "string" },
                "set": member_schema(),
                "format": { "type": "string" },
                "top": { "type": "integer", "description": "How many meta species to test (default 12)" }
            }),
        ),
    ];
    if mode == "build" {
        out.push(tool(
            "update_team",
            "Replace the current team in construction. Build mode only. Send the name, the six members with species, item, ability, nature, moves and stat_points (0-32 each, 66 total), and game_plan written in the app language. If the result has game_plan_issue, fix the plan and call again.",
            json!({ "team": team_schema() }),
        ));
    }
    Value::Array(out)
}

/// The member shape both team tools take. Spelled out because a bare
/// `"type": "object"` left models guessing (0.9.2: six failed shapes in a row).
fn team_schema() -> Value {
    let stats = |max: u64| {
        json!({
            "type": "object",
            "properties": {
                "hp": { "type": "integer", "maximum": max }, "atk": { "type": "integer", "maximum": max },
                "def": { "type": "integer", "maximum": max }, "spa": { "type": "integer", "maximum": max },
                "spd": { "type": "integer", "maximum": max }, "spe": { "type": "integer", "maximum": max }
            }
        })
    };
    json!({
        "type": "object",
        "properties": {
            "name": { "type": "string", "description": "Short team name shown in the app; always set it when building a team." },
            "game_plan": {
                "type": "object",
                "description": "Game plan shown in the team builder (Plan de partida). Every text in the app language; the app writes the Markdown, its headings and the team table.",
                "properties": {
                    "summary": { "type": "string", "description": "Two or three sentences: the win condition and how the team plays." },
                    "roles": { "type": "array", "items": { "type": "object", "properties": { "species": { "type": "string" }, "role": { "type": "string" } }, "required": ["species", "role"] } },
                    "leads": { "type": "array", "items": { "type": "object", "properties": { "lead": { "type": "array", "items": { "type": "string" }, "maxItems": 2 }, "when": { "type": "string" }, "why": { "type": "string" } }, "required": ["lead", "when", "why"] } },
                    "matchups": { "type": "array", "items": { "type": "object", "properties": { "threat": { "type": "string" }, "answer": { "type": "string" } }, "required": ["threat", "answer"] } },
                    "tips": { "type": "array", "items": { "type": "string" } }
                }
            },
            "members": {
                "type": "array",
                "maxItems": 6,
                "items": {
                    "type": "object",
                    "required": ["species"],
                    "properties": {
                        "species": { "type": "string", "description": "English Pokédex name, e.g. Heatran or Heatran-Mega." },
                        "item": { "type": "string", "description": "English item name; no item may repeat." },
                        "ability": { "type": "string" },
                        "nature": { "type": "string", "description": "English nature, e.g. Adamant." },
                        "moves": { "type": "array", "items": { "type": "string" }, "maxItems": 4 },
                        "stat_points": stats(32)
                    }
                }
            }
        },
        "required": ["members"]
    })
}

/// Adds wall-clock metrics to the provider usage object so the UI can show
/// tokens per second for the final answer.
fn enrich_usage(raw: Option<&str>, elapsed_ms: u64) -> Option<String> {
    let raw = raw?;
    let mut value: Value = serde_json::from_str(raw).ok()?;
    let completion = value
        .get("completion_tokens")
        .or_else(|| value.get("output_tokens"))
        .and_then(Value::as_u64)
        .unwrap_or(0);
    if completion > 0 && elapsed_ms > 0 {
        let tps = completion as f64 / (elapsed_ms as f64 / 1000.0);
        value["elapsed_ms"] = json!(elapsed_ms);
        value["tokens_per_second"] = json!((tps * 10.0).round() / 10.0);
    }
    Some(value.to_string())
}

fn member_schema() -> Value {
    json!({
        "type": "object",
        "description": "species, item, ability, nature, moves (up to 4) and stat_points (hp/atk/def/spa/spd/spe, 0-32 each, 66 total)"
    })
}

/// Makes a stored conversation acceptable to strict chat templates (several
/// NVIDIA NIM and Mistral models reject anything but strictly alternating
/// turns). A stopped or interrupted generation leaves gaps: a user message
/// with no answer, or a tool round with no closing reply. Sending the next
/// message on top of that history failed, so the Coach "stopped working".
fn normalize_history(messages: Vec<ChatMessage>) -> Vec<ChatMessage> {
    use std::collections::HashSet;
    let mut out: Vec<ChatMessage> = Vec::with_capacity(messages.len());
    let mut open_calls: Vec<String> = Vec::new();
    let mut known_calls: HashSet<String> = HashSet::new();
    let close_open_calls = |out: &mut Vec<ChatMessage>, open: &mut Vec<String>| {
        for id in open.drain(..) {
            out.push(ChatMessage {
                role: "tool".into(),
                content: r#"{"error":"interrupted"}"#.into(),
                reasoning: None,
                tool_calls: None,
                tool_call_id: Some(id),
                name: None,
            });
        }
    };
    let interrupted_reply = || ChatMessage {
        role: "assistant".into(),
        content: "(Respuesta interrumpida.)".into(),
        reasoning: None,
        tool_calls: None,
        tool_call_id: None,
        name: None,
    };
    for message in messages {
        match message.role.as_str() {
            "tool" => {
                let id = message.tool_call_id.clone().unwrap_or_default();
                if !known_calls.contains(&id) {
                    continue; // orphan result: its call was never stored
                }
                open_calls.retain(|open| open != &id);
                out.push(message);
            }
            role => {
                close_open_calls(&mut out, &mut open_calls);
                let previous = out.last().map(|m| m.role.as_str());
                if role == "user" {
                    match previous {
                        Some("user") => {
                            let last = out.last_mut().expect("previous exists");
                            last.content = format!(
                                "{}

{}",
                                last.content, message.content
                            );
                            continue;
                        }
                        Some("tool") => out.push(interrupted_reply()),
                        _ => {}
                    }
                }
                if let Some(calls) = &message.tool_calls {
                    for call in calls {
                        known_calls.insert(call.id.clone());
                        open_calls.push(call.id.clone());
                    }
                }
                out.push(message);
            }
        }
    }
    close_open_calls(&mut out, &mut open_calls);
    out
}

/// A team from the loose JSON a model sends to `validate_team`: an object with
/// `members`, a bare list of members, or a single member. Only `species` is
/// required; unknown or misspelled fields are ignored and `stat_points` feed
/// the EVs. Strict `Team` deserialisation rejected every payload, so the
/// Coach looped on "invalid team payload" until it ran out of rounds.
fn team_from_tool_args(
    value: &Value,
    format: crate::domain::format::Format,
) -> Option<crate::domain::team::Team> {
    use crate::domain::stat_points::{evs_to_stat_points, stat_points_to_evs};
    use crate::domain::team::{Team, TeamMember};
    use crate::domain::{EvSpread, StatPointSpread};
    let list: Vec<&Value> = match value {
        Value::Array(items) => items.iter().collect(),
        Value::Object(map) => match map.get("members") {
            Some(Value::Array(items)) => items.iter().collect(),
            _ if map.contains_key("species") => vec![value],
            _ => return None,
        },
        _ => return None,
    };
    let text = |v: &Value, key: &str| v.get(key).and_then(Value::as_str).map(str::to_string);
    let members: Vec<TeamMember> = list
        .into_iter()
        .filter_map(|raw| {
            let species = text(raw, "species")?.trim().to_string();
            if species.is_empty() {
                return None;
            }
            let mut member = TeamMember::empty(species);
            member.item = text(raw, "item");
            member.ability = text(raw, "ability");
            member.nature = raw
                .get("nature")
                .and_then(|n| serde_json::from_value(n.clone()).ok());
            member.moves = raw
                .get("moves")
                .and_then(Value::as_array)
                .map(|moves| {
                    moves
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .take(4)
                        .collect()
                })
                .unwrap_or_default();
            let points: Option<StatPointSpread> = raw
                .get("stat_points")
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            let evs: Option<EvSpread> = raw
                .get("evs")
                .and_then(|v| serde_json::from_value(v.clone()).ok());
            match (points, evs) {
                (Some(points), _) if points.total() > 0 => {
                    member.evs = stat_points_to_evs(&points);
                    member.stat_points = points;
                }
                (_, Some(evs)) => {
                    member.stat_points = evs_to_stat_points(&evs);
                    member.evs = evs;
                }
                _ => {}
            }
            Some(member)
        })
        .collect();
    if members.is_empty() {
        return None;
    }
    Some(Team {
        id: None,
        name: String::new(),
        format,
        build_mode: crate::domain::BuildMode::Champions,
        notes: None,
        favorite: false,
        members,
        created_at: None,
        updated_at: None,
    })
}

/// Sends a Coach error to the UI and keeps it in the log: before this the
/// failures a user saw left no trace to diagnose afterwards.
fn emit_error(app: &AppHandle, conversation_id: &str, message: String) {
    tracing::warn!(conversation_id, %message, "coach error");
    let _ = app.emit(
        "coach:error",
        CoachError {
            conversation_id: conversation_id.to_string(),
            message,
        },
    );
}

fn tool(name: &str, description: &str, parameters: Value) -> Value {
    json!({
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": parameters,
                "additionalProperties": true
            }
        }
    })
}

#[cfg(test)]
mod history_tests {
    use super::*;
    use crate::services::open_code_go::{FunctionCall, ToolCall};

    fn msg(role: &str, content: &str) -> ChatMessage {
        ChatMessage {
            role: role.into(),
            content: content.into(),
            reasoning: None,
            tool_calls: None,
            tool_call_id: None,
            name: None,
        }
    }

    fn call(id: &str) -> ToolCall {
        ToolCall {
            id: id.into(),
            call_type: "function".into(),
            function: FunctionCall {
                name: "update_team".into(),
                arguments: "{}".into(),
            },
        }
    }

    fn roles(messages: &[ChatMessage]) -> Vec<&str> {
        messages.iter().map(|m| m.role.as_str()).collect()
    }

    #[test]
    fn a_stopped_answer_does_not_leave_two_user_turns_in_a_row() {
        let out = normalize_history(vec![
            msg("system", "s"),
            msg("user", "arma el equipo"),
            msg("user", "arma el equipo"),
        ]);
        assert_eq!(roles(&out), vec!["system", "user"]);
        assert!(out[1].content.contains(
            "arma el equipo

arma el equipo"
        ));
    }

    #[test]
    fn an_interrupted_tool_round_is_closed_before_the_next_user_turn() {
        let mut assistant = msg("assistant", "");
        assistant.tool_calls = Some(vec![call("a"), call("b")]);
        let mut result_a = msg("tool", "{}");
        result_a.tool_call_id = Some("a".into());
        let out = normalize_history(vec![
            msg("system", "s"),
            msg("user", "hazlo"),
            assistant,
            result_a,
            msg("user", "¿sigues?"),
        ]);
        assert_eq!(
            roles(&out),
            vec![
                "system",
                "user",
                "assistant",
                "tool",
                "tool",
                "assistant",
                "user"
            ]
        );
        assert_eq!(out[4].tool_call_id.as_deref(), Some("b"));
    }

    #[test]
    fn orphan_tool_results_are_dropped() {
        let mut orphan = msg("tool", "{}");
        orphan.tool_call_id = Some("ghost".into());
        let out = normalize_history(vec![msg("user", "hola"), orphan, msg("assistant", "hola")]);
        assert_eq!(roles(&out), vec!["user", "assistant"]);
    }

    #[test]
    fn a_clean_history_is_unchanged() {
        let out = normalize_history(vec![
            msg("system", "s"),
            msg("user", "a"),
            msg("assistant", "b"),
            msg("user", "c"),
        ]);
        assert_eq!(roles(&out), vec!["system", "user", "assistant", "user"]);
    }
}

#[cfg(test)]
mod tool_args_tests {
    use super::*;
    use crate::domain::format::Format;

    fn rillaboom() -> Value {
        json!({ "species": "Rillaboom", "item": "Assault Vest", "ability": "Grassy Surge",
                "nature": "Adamant", "moves": ["Grassy Glide", "Fake Out", "Wood Hammer", "High Horsepower"],
                "stat_points": { "hp": 28, "atk": 32, "def": 0, "spa": 0, "spd": 6, "spe": 0 } })
    }

    #[test]
    fn accepts_every_shape_the_model_sent() {
        for value in [
            json!({ "members": [rillaboom()] }),
            json!([rillaboom()]),
            rillaboom(),
        ] {
            let team = team_from_tool_args(&value, Format::md()).expect("parsed");
            assert_eq!(team.members.len(), 1);
            assert_eq!(team.members[0].species, "Rillaboom");
        }
        assert!(team_from_tool_args(&json!({ "foo": 1 }), Format::md()).is_none());
    }

    #[test]
    fn stat_points_count_as_assigned_evs() {
        let team = team_from_tool_args(&json!({ "members": [rillaboom()] }), Format::md()).unwrap();
        let member = &team.members[0];
        assert_eq!(member.stat_points.total(), 66);
        assert!(member.evs.total() > 0, "EVs mirror the stat points");
    }

    #[test]
    fn a_misspelled_nature_is_dropped_not_fatal() {
        let mut raw = rillaboom();
        raw["nature"] = json!("Firme");
        let team = team_from_tool_args(&raw, Format::md()).unwrap();
        assert!(team.members[0].nature.is_none());
    }
}

#[cfg(test)]
mod validation_prompt_tests {
    use super::SYSTEM_PROMPT;
    use crate::services::regulations::Violation;

    /// Exhaustive on purpose: a new violation does not compile here until it
    /// has a name, and the test fails until the prompt explains it. In 0.9.5
    /// the Coach did not know which checks the builder runs.
    fn kind(violation: &Violation) -> &'static str {
        match violation {
            Violation::TeamIncomplete { .. } => "team_incomplete",
            Violation::SpeciesNotAllowed { .. } => "species_not_allowed",
            Violation::ItemBanned { .. } => "item_banned",
            Violation::MoveBanned { .. } => "move_banned",
            Violation::TooManyRestricted { .. } => "too_many_restricted",
            Violation::RestrictedNotInSeason { .. } => "restricted_not_in_season",
            Violation::DuplicateSpecies { .. } => "duplicate_species",
            Violation::DuplicateItem { .. } => "duplicate_item",
            Violation::MissingItem { .. } => "missing_item",
            Violation::MissingAbility { .. } => "missing_ability",
            Violation::MissingNature { .. } => "missing_nature",
            Violation::MissingMoves { .. } => "missing_moves",
            Violation::EvsNotAssigned { .. } => "evs_not_assigned",
            Violation::StatPointsInvalid { .. } => "stat_points_invalid",
            Violation::ItemNotAllowed { .. } => "item_not_allowed",
            Violation::MoveNotAllowed { .. } => "move_not_allowed",
        }
    }

    #[test]
    fn the_prompt_explains_every_builder_violation() {
        let s = || String::new();
        let all = [
            Violation::TeamIncomplete { filled: 0 },
            Violation::SpeciesNotAllowed { species: s() },
            Violation::ItemBanned {
                species: s(),
                item: s(),
            },
            Violation::MoveBanned {
                species: s(),
                mv: s(),
            },
            Violation::TooManyRestricted {
                allowed: 0,
                found: 0,
            },
            Violation::RestrictedNotInSeason {
                species: s(),
                season: s(),
            },
            Violation::DuplicateSpecies { species: s() },
            Violation::DuplicateItem { item: s() },
            Violation::MissingItem {
                slot: 0,
                species: s(),
            },
            Violation::MissingAbility {
                slot: 0,
                species: s(),
            },
            Violation::MissingNature {
                slot: 0,
                species: s(),
            },
            Violation::MissingMoves {
                slot: 0,
                species: s(),
                have: 0,
                need: 0,
            },
            Violation::EvsNotAssigned {
                slot: 0,
                species: s(),
            },
            Violation::StatPointsInvalid {
                slot: 0,
                species: s(),
                total: 0,
            },
            Violation::ItemNotAllowed {
                slot: 0,
                species: s(),
                item: s(),
            },
            Violation::MoveNotAllowed {
                slot: 0,
                species: s(),
                mv: s(),
            },
        ];
        for violation in &all {
            let name = kind(violation);
            let serialized = serde_json::to_value(violation).unwrap();
            assert_eq!(serialized["kind"], name, "kind name drifted from serde");
            assert!(
                SYSTEM_PROMPT.contains(&format!("`{name}`")),
                "system.md does not explain `{name}`"
            );
        }
    }
}

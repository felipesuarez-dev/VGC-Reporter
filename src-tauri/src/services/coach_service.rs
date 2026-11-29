use crate::config;
use crate::domain::coach::{
    CoachConversation, CoachConversationDetail, CoachDelta, CoachDone, CoachError, CoachModel,
    CoachStatus, CoachToolCall,
};
use crate::domain::format::Format;
use crate::error::AppError;
use crate::services::coach_secret::{FileSecretStore, SecretStore};
use crate::services::open_code_go::{ChatMessage, OpenCodeGoClient, StreamEvent, ToolCall};
use crate::storage::{CoachRepo, SettingsRepo};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{mpsc, oneshot, Mutex};

const SYSTEM_PROMPT: &str = include_str!("../../prompts/coach/system.md");
const MAX_TOOL_ROUNDS: usize = 8;

#[derive(Clone)]
pub struct CoachService {
    repo: Arc<CoachRepo>,
    secret: Arc<dyn SecretStore>,
    fallback: Arc<FileSecretStore>,
    client: OpenCodeGoClient,
    settings: Arc<SettingsRepo>,
    aborts: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    pending_tools: Arc<Mutex<HashMap<String, oneshot::Sender<Value>>>>,
}

impl CoachService {
    pub fn new(
        repo: CoachRepo,
        secret: Arc<dyn SecretStore>,
        fallback: FileSecretStore,
        settings: Arc<SettingsRepo>,
    ) -> Result<Self, AppError> {
        Ok(Self {
            repo: Arc::new(repo),
            secret,
            fallback: Arc::new(fallback),
            client: OpenCodeGoClient::new()?,
            settings,
            aborts: Arc::new(Mutex::new(HashMap::new())),
            pending_tools: Arc::new(Mutex::new(HashMap::new())),
        })
    }

    pub fn status(&self) -> CoachStatus {
        let stored_secret = self.secret.get().ok().flatten();
        let stored_file = self.fallback.get().ok().flatten();
        let env = env_key();
        let has_key = stored_secret.is_some() || stored_file.is_some() || env.is_some();
        CoachStatus {
            has_key,
            key_store: if stored_file.is_some() {
                "file".into()
            } else if stored_secret.is_some() {
                self.secret.kind().into()
            } else if env.is_some() {
                "env".into()
            } else {
                "none".into()
            },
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
        if let Some(key) = self.secret.get()? {
            return Ok(Some(key));
        }
        if let Some(key) = self.fallback.get()? {
            return Ok(Some(key));
        }
        // Development/shortcut fallback: the environment variable is read
        // in-memory only and never persisted.
        Ok(env_key())
    }

    pub async fn models(&self) -> Result<Vec<CoachModel>, AppError> {
        let key = self.get_key()?;
        self.client.models(key.as_deref()).await
    }

    pub async fn usage(&self) -> Result<String, AppError> {
        let key = self
            .get_key()?
            .ok_or_else(|| AppError::Validation("Falta la API key de OpenCode Go.".into()))?;
        self.client.usage(&key).await
    }

    pub async fn set_key(&self, key: &str) -> Result<CoachStatus, AppError> {
        let trimmed = key.trim();
        if trimmed.is_empty() {
            return Err(AppError::Validation("La API key está vacía.".into()));
        }
        // `/usage` is the subscription check; `/models` is public.
        self.client.usage(trimmed).await?;
        if self.secret.set(trimmed).is_err() {
            tracing::warn!("keychain write failed; falling back to the private file");
            self.fallback.set(trimmed)?;
        }
        Ok(self.status())
    }

    pub fn delete_key(&self) -> Result<CoachStatus, AppError> {
        let _ = self.secret.delete();
        let _ = self.fallback.delete();
        Ok(self.status())
    }

    pub fn list(&self) -> Result<Vec<CoachConversation>, AppError> {
        self.repo.list()
    }

    pub fn create(&self, team_json: Option<String>) -> Result<CoachConversation, AppError> {
        let model = self
            .settings
            .get(config::SETTING_COACH_MODEL)
            .ok()
            .flatten()
            .unwrap_or_else(|| "deepseek-v4.1-flash".into());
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
    }

    pub async fn tool_result(&self, call_id: String, result: Value) -> Result<(), AppError> {
        let sender = self.pending_tools.lock().await.remove(&call_id);
        sender
            .ok_or_else(|| AppError::NotFound(format!("tool call {call_id}")))?
            .send(result)
            .map_err(|_| AppError::Internal("tool call receiver dropped".into()))
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn send(
        &self,
        app: AppHandle,
        id: String,
        content: String,
        model: String,
        effort: Option<String>,
    ) -> Result<(), AppError> {
        let detail = self
            .repo
            .get(&id)?
            .ok_or_else(|| AppError::NotFound(format!("conversation {id}")))?;
        let key = self
            .get_key()?
            .ok_or_else(|| AppError::Validation("Falta la API key de OpenCode Go.".into()))?;
        let team_json = detail.conversation.team_json.clone();
        self.repo
            .update_settings(&id, &model, effort.as_deref(), team_json.as_deref())?;
        self.repo
            .append(&id, "user", &content, None, None, None, None, None)?;

        let mut messages = vec![ChatMessage {
            role: "system".into(),
            content: SYSTEM_PROMPT.to_string(),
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

        let service = self.clone();
        tokio::spawn(async move {
            service.run(app, id, key, model, effort, messages).await;
        });
        Ok(())
    }

    async fn run(
        &self,
        app: AppHandle,
        id: String,
        key: String,
        model: String,
        effort: Option<String>,
        mut messages: Vec<ChatMessage>,
    ) {
        let abort = Arc::new(AtomicBool::new(false));
        self.aborts.lock().await.insert(id.clone(), abort.clone());
        for _round in 0..MAX_TOOL_ROUNDS {
            if abort.load(Ordering::Relaxed) {
                let _ = app.emit(
                    "coach:error",
                    CoachError {
                        conversation_id: id.clone(),
                        message: "Generación detenida.".into(),
                    },
                );
                return;
            }
            let (tx, mut rx) = mpsc::channel(64);
            let client = self.client.clone();
            let key = key.clone();
            let id_for_stream = id.clone();
            let model_stream = model.clone();
            let effort_stream = effort.clone();
            let messages_stream = messages.clone();
            let abort_stream = abort.clone();
            let tools = tools_json();
            let handle = tokio::spawn(async move {
                client
                    .chat_stream(
                        &key,
                        &id_for_stream,
                        &model_stream,
                        effort_stream.as_deref(),
                        &messages_stream,
                        Some(&tools),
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
                        let _ = app.emit(
                            "coach:error",
                            CoachError {
                                conversation_id: id.clone(),
                                message,
                            },
                        );
                    }
                }
            }
            let result = match handle.await {
                Ok(Ok(result)) => result,
                Ok(Err(error)) => {
                    let _ = app.emit(
                        "coach:error",
                        CoachError {
                            conversation_id: id.clone(),
                            message: error.to_string(),
                        },
                    );
                    return;
                }
                Err(error) => {
                    let _ = app.emit(
                        "coach:error",
                        CoachError {
                            conversation_id: id.clone(),
                            message: error.to_string(),
                        },
                    );
                    return;
                }
            };
            if abort.load(Ordering::Relaxed) {
                return;
            }
            if result.tool_calls.is_empty() {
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
                    result.usage.as_deref(),
                );
                match message {
                    Ok(message) => {
                        let _ = app.emit(
                            "coach:done",
                            CoachDone {
                                conversation_id: id.clone(),
                                message_id: message.id,
                                usage: result.usage,
                            },
                        );
                    }
                    Err(error) => {
                        let _ = app.emit(
                            "coach:error",
                            CoachError {
                                conversation_id: id.clone(),
                                message: error.to_string(),
                            },
                        );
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
                let output = self.execute_tool(&app, &call).await;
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
        let _ = app.emit(
            "coach:error",
            CoachError {
                conversation_id: id,
                message: "El Coach superó el máximo de rondas de herramientas.".into(),
            },
        );
    }

    async fn execute_tool(&self, app: &AppHandle, call: &ToolCall) -> Value {
        let args: Value =
            serde_json::from_str(&call.function.arguments).unwrap_or_else(|_| json!({}));
        let result = self
            .execute_rust_tool(app, &call.function.name, &args)
            .await;
        match result {
            Some(value) => value,
            None => self.request_frontend_tool(app, call).await,
        }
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
                let top = args.get("top").and_then(Value::as_u64).unwrap_or(40) as usize;
                match state.meta.get_meta(format, Some(top), None, None).await {
                    Ok(snapshot) => Some(json!(snapshot)),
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
                let team = args.get("team").cloned().and_then(|value| {
                    serde_json::from_value::<crate::domain::team::Team>(value).ok()
                });
                let Some(team) = team else {
                    return Some(json!({ "error": "invalid team payload" }));
                };
                match crate::services::regulations::rules_for_code(format.cache_id()) {
                    Some(rules) => Some(json!({ "violations": rules.validate_team(&team) })),
                    None => Some(json!({ "error": "unknown regulation" })),
                }
            }
            _ => None,
        }
    }

    async fn request_frontend_tool(&self, app: &AppHandle, call: &ToolCall) -> Value {
        let (tx, rx) = oneshot::channel();
        self.pending_tools.lock().await.insert(call.id.clone(), tx);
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

fn env_key() -> Option<String> {
    std::env::var("OPENCODE_GO")
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

fn tools_json() -> Value {
    json!([
        tool(
            "get_format_state",
            "Current regulation, season, dates and roster status.",
            json!({})
        ),
        tool(
            "get_meta_usage",
            "Usage, win rate, Top 8 and teams by source.",
            json!({
                "format": { "type": "string", "description": "Regulation id, e.g. regulation-m-c" },
                "top": { "type": "integer", "description": "How many species (default 40)" }
            })
        ),
        tool(
            "get_cores",
            "Published cores of a given size.",
            json!({
                "format": { "type": "string" },
                "size": { "type": "integer", "description": "2 to 6" }
            })
        ),
        tool(
            "get_species",
            "Types, base stats and abilities of a species.",
            json!({
                "species": { "type": "string" }
            })
        ),
        tool(
            "get_sets",
            "Published sets for a species.",
            json!({
                "species": { "type": "string" }
            })
        ),
        tool(
            "get_top_teams",
            "Recent top teams with members and sets.",
            json!({
                "format": { "type": "string" },
                "limit": { "type": "integer" }
            })
        ),
        tool("list_teams", "Saved teams.", json!({})),
        tool(
            "get_team",
            "One saved team by id.",
            json!({
                "id": { "type": "integer" }
            })
        ),
        tool(
            "validate_team",
            "Legality errors for a team.",
            json!({
                "format": { "type": "string" },
                "team": { "type": "object" }
            })
        ),
        tool(
            "damage_calc",
            "Damage calculation (frontend).",
            json!({
                "attacker": { "type": "object" },
                "defender": { "type": "object" },
                "move": { "type": "string" }
            })
        ),
        tool(
            "speed_tiers",
            "Speed comparison (frontend).",
            json!({
                "species": { "type": "array", "items": { "type": "string" } }
            })
        ),
        tool(
            "audit_team",
            "Roles, weaknesses and threats (frontend).",
            json!({
                "team": { "type": "object" }
            })
        ),
        tool(
            "matchup",
            "Matrix, plan and turn order (frontend).",
            json!({
                "our_team": { "type": "object" },
                "rival_team": { "type": "object" }
            })
        )
    ])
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

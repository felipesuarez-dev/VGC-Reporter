//! OpenCode Go API client.
//!
//! Endpoint map:
//! - chat:  `POST https://opencode.ai/inference/go/openai/v1/chat/completions`
//! - models `GET  https://opencode.ai/inference/go/v1/models`
//! - usage  `GET  https://opencode.ai/inference/go/v1/usage`
//!
//! The client only does transport + SSE parsing. Key storage and the tool
//! loop live in `coach_service`.

use crate::domain::coach::CoachModel;
use crate::error::AppError;
use crate::services::coach_provider::ProviderConfig;
use futures::stream::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::mpsc::Sender;

pub const API_BASE: &str = "https://opencode.ai/inference/go/openai/v1";
pub const MODELS_URL: &str = "https://opencode.ai/inference/go/v1/models";
pub const USAGE_URL: &str = "https://opencode.ai/inference/go/v1/usage";

#[derive(Clone)]
pub struct OpenCodeGoClient {
    http: reqwest::Client,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: String,
    #[serde(default)]
    pub content: String,
    // Optional fields must be omitted, not serialized as `null`: OpenCode Go
    // rejects `"name": null` with `messages[0].name: Value is not nullable`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_calls: Option<Vec<ToolCall>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolCall {
    pub id: String,
    #[serde(rename = "type", default = "tool_type")]
    pub call_type: String,
    pub function: FunctionCall,
}

fn tool_type() -> String {
    "function".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FunctionCall {
    pub name: String,
    pub arguments: String,
}

#[derive(Debug, Clone)]
pub enum StreamEvent {
    Content(String),
    Reasoning(String),
    /// Fully assembled tool call (id/name/arguments).
    ToolCall(ToolCall),
    Usage(String),
    Error(String),
}

#[derive(Debug, Clone, Default)]
pub struct StreamResult {
    pub content: String,
    pub reasoning: String,
    pub tool_calls: Vec<ToolCall>,
    pub usage: Option<String>,
    /// The model stopped at its output-token limit (`finish_reason: length`).
    pub truncated: bool,
}

impl OpenCodeGoClient {
    pub fn new() -> Result<Self, AppError> {
        let http = reqwest::Client::builder()
            .user_agent(crate::config::APP_USER_AGENT)
            .timeout(std::time::Duration::from_secs(180))
            .build()
            .map_err(AppError::from)?;
        Ok(Self { http })
    }

    pub async fn models(
        &self,
        provider: &ProviderConfig,
        key: Option<&str>,
    ) -> Result<Vec<CoachModel>, AppError> {
        if provider.models_url.is_empty() {
            return Err(AppError::Validation(
                "Configura la URL base del proveedor.".into(),
            ));
        }
        let mut req = self.http.get(&provider.models_url);
        if let Some(key) = key {
            req = req.bearer_auth(key);
            // Anthropic's model list ignores Bearer auth: it wants its own
            // headers, otherwise every key is rejected.
            if provider.id == "anthropic" {
                req = req
                    .header("x-api-key", key)
                    .header("anthropic-version", "2023-06-01");
            }
        }
        let response = req.send().await?;
        let status = response.status();
        if !status.is_success() {
            tracing::warn!(provider = %provider.id, %status, "coach model list failed");
            if status.as_u16() == 401 || status.as_u16() == 403 {
                return Err(AppError::Validation(format!(
                    "{} rechazó la API key.",
                    provider.name
                )));
            }
            return Err(AppError::Http(format!(
                "{} no pudo listar los modelos ({status}).",
                provider.name
            )));
        }
        let body: Value = response.json().await?;
        let mut models = parse_models(&body);
        // NVIDIA's developer program is free (rate-limited) for every catalog
        // model, but /models publishes no prices, so nothing got the badge.
        if FREE_TIER_PROVIDERS.contains(&provider.id.as_str()) {
            for model in &mut models {
                model.free = true;
            }
        }
        if models.is_empty() {
            tracing::warn!(provider = %provider.id, "coach model list had no chat models with tools");
        }
        Ok(models)
    }

    /// `/usage` only exists for OpenCode Go. Other providers return `None`.
    pub async fn usage(
        &self,
        provider: &ProviderConfig,
        key: &str,
    ) -> Result<Option<String>, AppError> {
        let Some(url) = provider.usage_url.as_deref() else {
            return Ok(None);
        };
        let response = self.http.get(url).bearer_auth(key).send().await?;
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        if status.as_u16() == 401 || status.as_u16() == 403 {
            return Err(AppError::Validation(format!(
                "{} rechazó la API key.",
                provider.name
            )));
        }
        if !status.is_success() {
            return Err(AppError::Http(format!(
                "{} usage returned {status}: {text}",
                provider.name
            )));
        }
        let value: Value = serde_json::from_str(&text).unwrap_or(Value::String(text));
        Ok(Some(value.to_string()))
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn chat_stream(
        &self,
        provider: &ProviderConfig,
        key: &str,
        conversation_id: &str,
        model: &str,
        effort: Option<&str>,
        messages: &[ChatMessage],
        tools: Option<&Value>,
        abort: std::sync::Arc<std::sync::atomic::AtomicBool>,
        tx: Sender<StreamEvent>,
    ) -> Result<StreamResult, AppError> {
        if provider.base_url.is_empty() {
            return Err(AppError::Validation(
                "Configura la URL base del proveedor.".into(),
            ));
        }
        let mut body = serde_json::json!({
            "model": model,
            "messages": messages,
            "stream": true,
            "stream_options": { "include_usage": true },
        });
        if let Some(effort) = effort {
            body["reasoning_effort"] = Value::String(effort.to_string());
        }
        if let Some(tools) = tools {
            body["tools"] = tools.clone();
            body["tool_choice"] = Value::String("auto".into());
        }

        let base = provider.base_url.trim_end_matches('/');
        let mut request = self
            .http
            .post(format!("{base}/chat/completions"))
            .bearer_auth(key)
            .json(&body);
        if provider.id.starts_with("opencode") {
            request = request.header("x-opencode-session", conversation_id);
        }
        if provider.id == "openrouter" {
            request = request
                .header(
                    "HTTP-Referer",
                    "https://github.com/felipesuarez-dev/VGC-Reporter",
                )
                .header("X-Title", "VGC Reporter");
        }
        if provider.id == "anthropic" {
            request = request.header("anthropic-version", "2023-06-01");
        }
        let response = request.send().await?;
        let status = response.status();
        if !status.is_success() {
            let text = response.text().await.unwrap_or_default();
            let message = explain_provider_error(&provider.name, Some(status.as_u16()), &text);
            return Err(AppError::Http(message));
        }

        let mut stream = response.bytes_stream();
        let mut buffer = String::new();
        let mut result = StreamResult::default();
        let mut tool_acc: std::collections::BTreeMap<usize, (String, String, String)> =
            std::collections::BTreeMap::new();

        while let Some(chunk) = stream.next().await {
            if abort.load(std::sync::atomic::Ordering::Relaxed) {
                return Ok(result);
            }
            let chunk = chunk?;
            buffer.push_str(&String::from_utf8_lossy(&chunk));
            while let Some(index) = buffer.find('\n') {
                let line = buffer[..index].trim_end_matches('\r').to_string();
                buffer.drain(..=index);
                let Some(data) = line.strip_prefix("data:") else {
                    continue;
                };
                let data = data.trim();
                if data.is_empty() {
                    continue;
                }
                if data == "[DONE]" {
                    finish_tools(&tool_acc, &mut result, &tx).await;
                    return Ok(result);
                }
                let Ok(value) = serde_json::from_str::<Value>(data) else {
                    continue;
                };
                if let Some(error) = value.get("error") {
                    let message = explain_provider_error(&provider.name, None, &error.to_string());
                    tracing::warn!(provider = %provider.id, %message, "coach stream error");
                    let _ = tx.send(StreamEvent::Error(message.clone())).await;
                    return Err(AppError::Http(message));
                }
                if let Some(usage) = value.get("usage").filter(|u| !u.is_null()) {
                    let text = serde_json::to_string(usage).unwrap_or_default();
                    result.usage = Some(text.clone());
                    let _ = tx.send(StreamEvent::Usage(text)).await;
                }
                if value
                    .pointer("/choices/0/finish_reason")
                    .and_then(Value::as_str)
                    == Some("length")
                {
                    result.truncated = true;
                }
                let Some(choice) = value
                    .get("choices")
                    .and_then(|c| c.get(0))
                    .and_then(|c| c.get("delta"))
                else {
                    continue;
                };
                if let Some(content) = choice.get("content").and_then(Value::as_str) {
                    if !content.is_empty() {
                        result.content.push_str(content);
                        let _ = tx.send(StreamEvent::Content(content.to_string())).await;
                    }
                }
                let reasoning = choice
                    .get("reasoning_content")
                    .or_else(|| choice.get("reasoning"))
                    .and_then(Value::as_str);
                if let Some(reasoning) = reasoning {
                    if !reasoning.is_empty() {
                        result.reasoning.push_str(reasoning);
                        let _ = tx.send(StreamEvent::Reasoning(reasoning.to_string())).await;
                    }
                }
                if let Some(calls) = choice.get("tool_calls").and_then(Value::as_array) {
                    for call in calls {
                        let index = call.get("index").and_then(Value::as_u64).unwrap_or(0) as usize;
                        let slot = tool_acc.entry(index).or_default();
                        if let Some(id) = call.get("id").and_then(Value::as_str) {
                            if !id.is_empty() {
                                slot.0 = id.to_string();
                            }
                        }
                        if let Some(name) = call
                            .get("function")
                            .and_then(|f| f.get("name"))
                            .and_then(Value::as_str)
                        {
                            if !name.is_empty() {
                                slot.1 = name.to_string();
                            }
                        }
                        if let Some(args) = call
                            .get("function")
                            .and_then(|f| f.get("arguments"))
                            .and_then(Value::as_str)
                        {
                            slot.2.push_str(args);
                        }
                    }
                }
            }
        }
        finish_tools(&tool_acc, &mut result, &tx).await;
        Ok(result)
    }
}

async fn finish_tools(
    acc: &std::collections::BTreeMap<usize, (String, String, String)>,
    result: &mut StreamResult,
    tx: &Sender<StreamEvent>,
) {
    for (id, name, arguments) in acc.values() {
        if name.is_empty() {
            continue;
        }
        let call = ToolCall {
            id: if id.is_empty() {
                format!("call_{}", rand::random::<u32>())
            } else {
                id.clone()
            },
            call_type: "function".into(),
            function: FunctionCall {
                name: name.clone(),
                arguments: if arguments.trim().is_empty() {
                    "{}".into()
                } else {
                    arguments.clone()
                },
            },
        };
        result.tool_calls.push(call.clone());
        let _ = tx.send(StreamEvent::ToolCall(call)).await;
    }
}

pub fn parse_models(body: &Value) -> Vec<CoachModel> {
    let Some(data) = body.get("data").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for raw in data {
        let id = raw.get("id").and_then(Value::as_str).unwrap_or_default();
        if id.is_empty() {
            continue;
        }
        // Anthropic tags every entry `"type": "model"`; only an explicit
        // non-chat type (embedding, image…) is excluded.
        let kind = raw.get("type").and_then(Value::as_str).unwrap_or("chat");
        if !matches!(kind, "chat" | "model") || is_non_chat(id) {
            continue;
        }
        let capabilities = raw.get("capabilities");
        let tools = capabilities
            .and_then(|c| c.get("tools"))
            .and_then(|t| t.get("supported"))
            .and_then(Value::as_bool)
            .or_else(|| {
                raw.get("supported_parameters")
                    .and_then(Value::as_array)
                    .map(|values| values.iter().any(|v| v.as_str() == Some("tools")))
            })
            .unwrap_or(true);
        if !tools {
            continue;
        }
        let reasoning = capabilities.and_then(|c| c.get("reasoning"));
        let mut efforts = reasoning
            .and_then(|r| r.get("effort"))
            .and_then(Value::as_array)
            .map(|values| {
                values
                    .iter()
                    .filter_map(Value::as_str)
                    .map(str::to_string)
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        // OpenCode Go exposes every effort as a variant. Prefer the full
        // variant list over the short `capabilities.reasoning.effort` array.
        if let Some(variants) = raw.get("variants").and_then(Value::as_object) {
            let mut keys = variants
                .iter()
                .filter(|(_, value)| {
                    !value
                        .get("disabled")
                        .and_then(Value::as_bool)
                        .unwrap_or(false)
                })
                .map(|(key, _)| key.clone())
                .collect::<Vec<_>>();
            if !keys.is_empty() {
                keys.sort();
                efforts = keys;
            }
        }
        if efforts.is_empty() && looks_reasoning(id) {
            efforts = vec!["low".into(), "medium".into(), "high".into()];
        }
        let context = raw
            .get("limit")
            .and_then(|l| l.get("context"))
            .and_then(Value::as_u64)
            .or_else(|| raw.get("context_length").and_then(Value::as_u64))
            .map(|v| v as u32);
        let cost = raw
            .get("cost")
            .and_then(|c| c.get("text"))
            .and_then(|t| t.get("input"))
            .and_then(|i| i.get("price"))
            .and_then(Value::as_f64)
            .map(|v| v as f32);
        let free = is_free_model(raw, id);
        out.push(CoachModel {
            id: id.to_string(),
            name: raw
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or(id)
                .to_string(),
            context,
            cost,
            supports_tools: true,
            supports_reasoning: reasoning
                .and_then(|r| r.get("supported"))
                .and_then(Value::as_bool)
                .unwrap_or(!efforts.is_empty()),
            efforts,
            free,
        });
    }
    out.sort_by_key(|model| model.name.to_lowercase());
    out
}

/// Free to call: OpenCode lists a zero price per token, OpenRouter a zero
/// `pricing` and a `:free` suffix. Providers without price data are never
/// marked free, so the badge is only shown when the list says so.
fn is_free_model(raw: &Value, id: &str) -> bool {
    if id.ends_with(":free") {
        return true;
    }
    let zero = |value: Option<&Value>| match value {
        Some(Value::String(text)) => text.trim() == "0",
        Some(value) => value.as_f64() == Some(0.0),
        None => false,
    };
    let text = raw.get("cost").and_then(|cost| cost.get("text"));
    if let Some(text) = text {
        return zero(text.get("input").and_then(|i| i.get("price")))
            && zero(text.get("output").and_then(|o| o.get("price")));
    }
    let pricing = raw.get("pricing");
    zero(pricing.and_then(|p| p.get("prompt"))) && zero(pricing.and_then(|p| p.get("completion")))
}

fn is_non_chat(id: &str) -> bool {
    let id = id.to_lowercase();
    [
        "embed",
        "embedding",
        "tts",
        "whisper",
        "dall-e",
        "moderation",
        "audio",
        "image",
        "transcribe",
        "rerank",
        "diffusion",
        "flux",
        "sdxl",
        // NVIDIA NIM lists code-completion, PII, guardrail and detector
        // models next to chat ones; picking one as the default broke chat.
        "starcoder",
        "gliner",
        "guard",
        "safety",
        "detector",
        "retriever",
        "nvclip",
        "translate",
        "calibration",
    ]
    .iter()
    .any(|token| id.contains(token))
}

fn looks_reasoning(id: &str) -> bool {
    let id = id.to_lowercase();
    id.starts_with("o1")
        || id.starts_with("o3")
        || id.starts_with("o4")
        || id.contains("reason")
        || id.contains("thinking")
        || id.contains("r1")
}

/// A provider failure in words the user can act on. Providers word the same
/// problem many ways ("insufficient_quota", "out of credits", HTTP 402...);
/// showing the raw body hid that the account had simply run out of credit.
/// Providers whose whole catalog is free to call with a developer key.
const FREE_TIER_PROVIDERS: &[&str] = &["nvidia"];

pub fn explain_provider_error(provider: &str, status: Option<u16>, body: &str) -> String {
    let lower = body.to_lowercase();
    let has = |needles: &[&str]| needles.iter().any(|n| lower.contains(n));
    if lower.contains("freeusagelimiterror") {
        return format!(
            "{provider} no permite usar sus modelos gratis desde otras apps. Elige un modelo Gratis de OpenRouter o NVIDIA NIM, o activa OpenCode Go."
        );
    }
    if matches!(status, Some(401 | 403))
        || has(&["invalid api key", "invalid_api_key", "unauthorized"])
    {
        return format!("{provider} rechazó la API key o la cuenta no está activa. Revísala en Ajustes → Proveedores.");
    }
    if status == Some(402)
        || has(&[
            "insufficient_quota",
            "insufficient credit",
            "insufficient balance",
            "out of credits",
            "credit balance",
            "payment required",
            "exceeded your current quota",
            "billing",
        ])
    {
        return format!(
            "Sin saldo o cuota en {provider}: recarga créditos o elige un modelo con badge Gratis."
        );
    }
    if has(&[
        "context_length_exceeded",
        "maximum context length",
        "context window",
        "prompt is too long",
        "too many tokens",
        "reduce the length",
        "input is too long",
    ]) {
        return "La conversación ya no cabe en el contexto del modelo. Empieza una conversación nueva o elige un modelo con más contexto.".to_string();
    }
    if status == Some(404)
        || has(&[
            "model_not_found",
            "model not found",
            "does not exist",
            "no endpoints found",
        ])
    {
        return format!(
            "El modelo elegido ya no está disponible en {provider}. Elige otro en el selector."
        );
    }
    if status == Some(429) || has(&["rate limit", "rate_limit", "too many requests"]) {
        return format!("{provider} está limitando las peticiones (límite de uso). Espera un momento y reintenta.");
    }
    if status.is_some_and(|s| s >= 500) || has(&["overloaded", "service unavailable"]) {
        return format!(
            "{provider} tuvo un error propio ({}). Reintenta o cambia de modelo.",
            status
                .map(|s| s.to_string())
                .unwrap_or_else(|| "sin código".into())
        );
    }
    let snippet: String = body.chars().take(300).collect();
    match status {
        Some(code) => format!("{provider} devolvió {code}: {snippet}"),
        None => format!("{provider} cortó la respuesta: {snippet}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explains_the_usual_provider_failures() {
        let e = |status, body: &str| explain_provider_error("NVIDIA NIM", status, body);
        assert!(e(Some(402), "").contains("Sin saldo"));
        assert!(e(Some(429), r#"{"error":{"code":"insufficient_quota"}}"#).contains("Sin saldo"));
        assert!(e(
            Some(400),
            "This model's maximum context length is 8192 tokens"
        )
        .contains("contexto"));
        assert!(e(Some(401), "").contains("API key"));
        assert!(e(Some(404), "model_not_found").contains("ya no está disponible"));
        assert!(e(Some(429), "Rate limit reached").contains("limitando"));
        assert!(e(Some(503), "").contains("error propio"));
        assert!(e(None, "FreeUsageLimitError").contains("modelos gratis"));
        assert!(e(Some(418), "teapot").contains("418"));
    }

    #[test]
    fn marks_free_models_only_when_the_list_says_so() {
        let body = serde_json::json!({ "data": [
            { "id": "big-pickle", "type": "chat",
              "cost": { "text": { "input": { "price": 0 }, "output": { "price": 0 } } } },
            { "id": "claude-sonnet-4-5", "type": "chat",
              "cost": { "text": { "input": { "price": 3 }, "output": { "price": 15 } } } },
            { "id": "nvidia/nemotron-3.5-lightning:free",
              "pricing": { "prompt": "0", "completion": "0" },
              "supported_parameters": ["tools"] },
            { "id": "openai/gpt-5", "pricing": { "prompt": "0.000002", "completion": "0.00001" },
              "supported_parameters": ["tools"] },
            { "id": "z-ai/glm-5.3-flash", "object": "model" }
        ]});
        let free: Vec<(String, bool)> = parse_models(&body)
            .into_iter()
            .map(|m| (m.id, m.free))
            .collect();
        let lookup = |id: &str| free.iter().find(|(m, _)| m == id).map(|(_, f)| *f);
        assert_eq!(lookup("big-pickle"), Some(true));
        assert_eq!(lookup("claude-sonnet-4-5"), Some(false));
        assert_eq!(lookup("nvidia/nemotron-3.5-lightning:free"), Some(true));
        assert_eq!(lookup("openai/gpt-5"), Some(false));
        assert_eq!(lookup("z-ai/glm-5.3-flash"), Some(false));
    }

    #[test]
    fn parses_models_and_keeps_only_chat_models_with_tools() {
        let body = serde_json::json!({
            "data": [
                {
                    "id": "deepseek-v4.1-flash",
                    "name": "DeepSeek V4.1 Flash",
                    "type": "chat",
                    "limit": { "context": 1000000 },
                    "cost": { "text": { "input": { "price": 0.15 } } },
                    "capabilities": {
                        "tools": { "supported": true },
                        "reasoning": { "supported": true, "effort": ["low","high","max"] }
                    }
                },
                {
                    "id": "image-model",
                    "name": "Image",
                    "type": "image",
                    "capabilities": { "tools": { "supported": true } }
                },
                {
                    "id": "no-tools",
                    "name": "No tools",
                    "type": "chat",
                    "capabilities": { "tools": { "supported": false } }
                }
            ]
        });
        let models = parse_models(&body);
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].id, "deepseek-v4.1-flash");
        assert_eq!(models[0].context, Some(1_000_000));
        assert_eq!(models[0].efforts, vec!["low", "high", "max"]);
    }

    #[test]
    fn omits_null_optional_message_fields() {
        let message = ChatMessage {
            role: "system".into(),
            content: "prompt".into(),
            reasoning: None,
            tool_calls: None,
            tool_call_id: None,
            name: None,
        };
        let value = serde_json::to_value(&message).unwrap();
        assert!(value.get("name").is_none());
        assert!(value.get("reasoning").is_none());
        assert!(value.get("tool_calls").is_none());
        assert!(value.get("tool_call_id").is_none());
    }

    #[test]
    fn accepts_openai_style_models_without_capabilities() {
        let body = serde_json::json!({
            "data": [
                { "id": "gpt-4.1", "name": "GPT-4.1" },
                { "id": "text-embedding-3-small", "name": "Embedding" }
            ]
        });
        let models = parse_models(&body);
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].id, "gpt-4.1");
        assert!(models[0].supports_tools);
    }

    #[test]
    fn skips_nvidia_models_that_cannot_chat() {
        let body = serde_json::json!({
            "data": [
                { "id": "bigcode/starcoder2-15b", "object": "model" },
                { "id": "nvidia/llama-3.1-nemotron-safety-guard-8b-v3", "object": "model" },
                { "id": "nvidia/nv-embedqa-mistral-7b-v2", "object": "model" },
                { "id": "fastino/gliner2-pii", "object": "model" },
                { "id": "moonshotai/kimi-k3.1-pro", "object": "model" }
            ]
        });
        let ids: Vec<String> = parse_models(&body).into_iter().map(|m| m.id).collect();
        assert_eq!(ids, vec!["moonshotai/kimi-k3.1-pro"]);
    }

    /// Anthropic tags its models `"type": "model"`; dropping them made every
    /// Anthropic key fail with "no devolvió modelos".
    #[test]
    fn accepts_anthropic_model_entries() {
        let body = serde_json::json!({
            "data": [
                { "id": "claude-sonnet-5-5", "type": "model", "display_name": "Claude Sonnet 5.5" }
            ]
        });
        let models = parse_models(&body);
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].id, "claude-sonnet-5-5");
    }
}

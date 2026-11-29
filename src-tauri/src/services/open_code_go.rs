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
    #[serde(default)]
    pub reasoning: Option<String>,
    #[serde(default)]
    pub tool_calls: Option<Vec<ToolCall>>,
    #[serde(default)]
    pub tool_call_id: Option<String>,
    #[serde(default)]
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

    pub async fn models(&self, key: Option<&str>) -> Result<Vec<CoachModel>, AppError> {
        let mut req = self.http.get(MODELS_URL);
        if let Some(key) = key {
            req = req.bearer_auth(key);
        }
        let response = req.send().await?;
        if !response.status().is_success() {
            return Err(AppError::Http(format!(
                "OpenCode Go models returned {}",
                response.status()
            )));
        }
        let body: Value = response.json().await?;
        Ok(parse_models(&body))
    }

    /// `/usage` is the subscription check: `/models` is public, so a bad key
    /// would otherwise look valid until the first chat attempt.
    pub async fn usage(&self, key: &str) -> Result<String, AppError> {
        let response = self.http.get(USAGE_URL).bearer_auth(key).send().await?;
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        if status.as_u16() == 401 || status.as_u16() == 403 {
            return Err(AppError::Validation(
                "OpenCode Go rechazó la API key. Comprueba que tu suscripción Go esté activa."
                    .into(),
            ));
        }
        if !status.is_success() {
            return Err(AppError::Http(format!(
                "OpenCode Go usage returned {status}: {text}"
            )));
        }
        let value: Value = serde_json::from_str(&text).unwrap_or(Value::String(text));
        Ok(format_usage(&value))
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn chat_stream(
        &self,
        key: &str,
        conversation_id: &str,
        model: &str,
        effort: Option<&str>,
        messages: &[ChatMessage],
        tools: Option<&Value>,
        abort: std::sync::Arc<std::sync::atomic::AtomicBool>,
        tx: Sender<StreamEvent>,
    ) -> Result<StreamResult, AppError> {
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

        let response = self
            .http
            .post(format!("{API_BASE}/chat/completions"))
            .bearer_auth(key)
            .header("x-opencode-session", conversation_id)
            .json(&body)
            .send()
            .await?;
        let status = response.status();
        if !status.is_success() {
            let text = response.text().await.unwrap_or_default();
            let message = if status.as_u16() == 401 || status.as_u16() == 403 {
                "OpenCode Go rechazó la API key o la suscripción Go no está activa.".to_string()
            } else if status.as_u16() == 429 {
                "OpenCode Go está limitando las peticiones. Espera un momento y reintenta."
                    .to_string()
            } else {
                format!("OpenCode Go devolvió {status}: {text}")
            };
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
                    let message = error
                        .get("message")
                        .and_then(Value::as_str)
                        .unwrap_or("OpenCode Go stream error");
                    let _ = tx.send(StreamEvent::Error(message.to_string())).await;
                    return Err(AppError::Http(message.to_string()));
                }
                if let Some(usage) = value.get("usage").filter(|u| !u.is_null()) {
                    let text = serde_json::to_string(usage).unwrap_or_default();
                    result.usage = Some(text.clone());
                    let _ = tx.send(StreamEvent::Usage(text)).await;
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
        let kind = raw.get("type").and_then(Value::as_str).unwrap_or("chat");
        if kind != "chat" {
            continue;
        }
        let tools = raw
            .get("capabilities")
            .and_then(|c| c.get("tools"))
            .and_then(|t| t.get("supported"))
            .and_then(Value::as_bool)
            .unwrap_or(false);
        if !tools {
            continue;
        }
        let reasoning = raw.get("capabilities").and_then(|c| c.get("reasoning"));
        let efforts = reasoning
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
        let context = raw
            .get("limit")
            .and_then(|l| l.get("context"))
            .and_then(Value::as_u64)
            .map(|v| v as u32);
        let cost = raw
            .get("cost")
            .and_then(|c| c.get("text"))
            .and_then(|t| t.get("input"))
            .and_then(|i| i.get("price"))
            .and_then(Value::as_f64)
            .map(|v| v as f32);
        out.push(CoachModel {
            id: raw
                .get("id")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string(),
            name: raw
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or_else(|| raw.get("id").and_then(Value::as_str).unwrap_or("model"))
                .to_string(),
            context,
            cost,
            supports_tools: true,
            supports_reasoning: reasoning
                .and_then(|r| r.get("supported"))
                .and_then(Value::as_bool)
                .unwrap_or(false),
            efforts,
        });
    }
    out.sort_by_key(|model| model.name.to_lowercase());
    out
}

fn format_usage(value: &Value) -> String {
    let keys = [
        ("rolling", ["rolling", "rolling_usage", "5h"].as_slice()),
        ("weekly", ["weekly", "weekly_usage", "7d"].as_slice()),
        ("monthly", ["monthly", "monthly_usage", "30d"].as_slice()),
    ];
    let mut parts = Vec::new();
    for (label, aliases) in keys {
        for alias in aliases {
            if let Some(found) = value.get(*alias) {
                parts.push(format!("{label}: {}", compact(found)));
                break;
            }
        }
    }
    if parts.is_empty() {
        compact(value)
    } else {
        parts.join(" · ")
    }
}

fn compact(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        other => serde_json::to_string(other).unwrap_or_default(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
    fn formats_usage_periods() {
        let value = serde_json::json!({
            "rolling": { "used": 12, "limit": 100 },
            "weekly": "34%"
        });
        let text = format_usage(&value);
        assert!(text.contains("rolling"));
        assert!(text.contains("weekly: 34%"));
    }
}

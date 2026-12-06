use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachConversation {
    pub id: String,
    pub title: String,
    pub model: String,
    #[serde(default)]
    pub effort: Option<String>,
    #[serde(default)]
    pub team_json: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachMessage {
    pub id: i64,
    pub conversation_id: String,
    pub role: String,
    pub content: String,
    #[serde(default)]
    pub reasoning: Option<String>,
    #[serde(default)]
    pub tool_calls_json: Option<String>,
    #[serde(default)]
    pub tool_call_id: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub usage_json: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachConversationDetail {
    pub conversation: CoachConversation,
    pub messages: Vec<CoachMessage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachModel {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub context: Option<u32>,
    #[serde(default)]
    pub cost: Option<f32>,
    #[serde(default)]
    pub supports_tools: bool,
    #[serde(default)]
    pub supports_reasoning: bool,
    #[serde(default)]
    pub efforts: Vec<String>,
    /// The provider lists it at zero cost (OpenCode free, OpenRouter `:free`).
    #[serde(default)]
    pub free: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachProviderInfo {
    pub id: String,
    pub name: String,
    pub base_url: String,
    pub models_url: String,
    #[serde(default)]
    pub usage_url: Option<String>,
    pub custom: bool,
    pub connected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachStatus {
    pub has_key: bool,
    /// `keychain`, `file`, `env` or `none`.
    pub key_store: String,
    pub provider: String,
    pub provider_name: String,
    pub providers: Vec<CoachProviderInfo>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub effort: Option<String>,
    #[serde(default)]
    pub usage: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachToolCall {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

/// Progress of any tool call (Rust or frontend), so the UI can show every
/// tool the Coach uses while it thinks, not only the ones the webview runs.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachStep {
    pub conversation_id: String,
    pub id: String,
    pub name: String,
    pub arguments: String,
    /// `running`, `done` or `error`.
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachDelta {
    pub conversation_id: String,
    /// `content` or `reasoning`.
    pub kind: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachDone {
    pub conversation_id: String,
    pub message_id: i64,
    #[serde(default)]
    pub usage: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct CoachError {
    pub conversation_id: String,
    pub message: String,
}

use crate::config;
use crate::error::AppError;
use crate::storage::SettingsRepo;

#[derive(Debug, Clone, Copy)]
pub struct ProviderPreset {
    pub id: &'static str,
    pub name: &'static str,
    pub base_url: &'static str,
    pub models_url: &'static str,
    pub usage_url: Option<&'static str>,
    pub env_var: Option<&'static str>,
    pub custom: bool,
}

#[derive(Debug, Clone)]
pub struct ProviderConfig {
    pub id: String,
    pub name: String,
    pub base_url: String,
    pub models_url: String,
    pub usage_url: Option<String>,
    pub env_var: Option<String>,
    pub custom: bool,
}

impl ProviderConfig {
    pub fn from_preset(preset: &'static ProviderPreset) -> Self {
        Self {
            id: preset.id.to_string(),
            name: preset.name.to_string(),
            base_url: preset.base_url.to_string(),
            models_url: preset.models_url.to_string(),
            usage_url: preset.usage_url.map(str::to_string),
            env_var: preset.env_var.map(str::to_string),
            custom: preset.custom,
        }
    }
}

pub const PRESETS: &[ProviderPreset] = &[
    ProviderPreset {
        id: "opencode-go",
        name: "OpenCode Go",
        base_url: "https://opencode.ai/inference/go/openai/v1",
        models_url: "https://opencode.ai/inference/go/v1/models",
        usage_url: Some("https://opencode.ai/inference/go/v1/usage"),
        env_var: Some("OPENCODE_GO"),
        custom: false,
    },
    ProviderPreset {
        id: "openai",
        name: "OpenAI",
        base_url: "https://api.openai.com/v1",
        models_url: "https://api.openai.com/v1/models",
        usage_url: None,
        env_var: Some("OPENAI_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "anthropic",
        name: "Anthropic",
        base_url: "https://api.anthropic.com/v1",
        models_url: "https://api.anthropic.com/v1/models",
        usage_url: None,
        env_var: Some("ANTHROPIC_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "google",
        name: "Google Gemini",
        base_url: "https://generativelanguage.googleapis.com/v1beta/openai",
        models_url: "https://generativelanguage.googleapis.com/v1beta/openai/models",
        usage_url: None,
        env_var: Some("GEMINI_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "openrouter",
        name: "OpenRouter",
        base_url: "https://openrouter.ai/api/v1",
        models_url: "https://openrouter.ai/api/v1/models",
        usage_url: None,
        env_var: Some("OPENROUTER_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "opencode",
        name: "OpenCode Zen",
        base_url: "https://opencode.ai/zen/v1",
        models_url: "https://opencode.ai/zen/v1/models",
        usage_url: None,
        env_var: Some("OPENCODE_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "deepseek",
        name: "DeepSeek",
        base_url: "https://api.deepseek.com/v1",
        models_url: "https://api.deepseek.com/v1/models",
        usage_url: None,
        env_var: Some("DEEPSEEK_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "xai",
        name: "xAI",
        base_url: "https://api.x.ai/v1",
        models_url: "https://api.x.ai/v1/models",
        usage_url: None,
        env_var: Some("XAI_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "mistral",
        name: "Mistral",
        base_url: "https://api.mistral.ai/v1",
        models_url: "https://api.mistral.ai/v1/models",
        usage_url: None,
        env_var: Some("MISTRAL_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "groq",
        name: "Groq",
        base_url: "https://api.groq.com/openai/v1",
        models_url: "https://api.groq.com/openai/v1/models",
        usage_url: None,
        env_var: Some("GROQ_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "together",
        name: "Together AI",
        base_url: "https://api.together.xyz/v1",
        models_url: "https://api.together.xyz/v1/models",
        usage_url: None,
        env_var: Some("TOGETHER_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "fireworks",
        name: "Fireworks AI",
        base_url: "https://api.fireworks.ai/inference/v1",
        models_url: "https://api.fireworks.ai/inference/v1/models",
        usage_url: None,
        env_var: Some("FIREWORKS_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "nvidia",
        name: "NVIDIA NIM",
        base_url: "https://integrate.api.nvidia.com/v1",
        models_url: "https://integrate.api.nvidia.com/v1/models",
        usage_url: None,
        env_var: Some("NVIDIA_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "cerebras",
        name: "Cerebras",
        base_url: "https://api.cerebras.ai/v1",
        models_url: "https://api.cerebras.ai/v1/models",
        usage_url: None,
        env_var: Some("CEREBRAS_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "sambanova",
        name: "SambaNova",
        base_url: "https://api.sambanova.ai/v1",
        models_url: "https://api.sambanova.ai/v1/models",
        usage_url: None,
        env_var: Some("SAMBANOVA_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "hyperbolic",
        name: "Hyperbolic",
        base_url: "https://api.hyperbolic.xyz/v1",
        models_url: "https://api.hyperbolic.xyz/v1/models",
        usage_url: None,
        env_var: Some("HYPERBOLIC_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "nebius",
        name: "Nebius AI Studio",
        base_url: "https://api.studio.nebius.com/v1",
        models_url: "https://api.studio.nebius.com/v1/models",
        usage_url: None,
        env_var: Some("NEBIUS_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "deepinfra",
        name: "DeepInfra",
        base_url: "https://api.deepinfra.com/v1/openai",
        models_url: "https://api.deepinfra.com/v1/openai/models",
        usage_url: None,
        env_var: Some("DEEPINFRA_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "siliconflow",
        name: "SiliconFlow",
        base_url: "https://api.siliconflow.cn/v1",
        models_url: "https://api.siliconflow.cn/v1/models",
        usage_url: None,
        env_var: Some("SILICONFLOW_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "moonshot",
        name: "Moonshot AI (Kimi)",
        base_url: "https://api.moonshot.ai/v1",
        models_url: "https://api.moonshot.ai/v1/models",
        usage_url: None,
        env_var: Some("MOONSHOT_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "qwen",
        name: "Alibaba Cloud Qwen",
        base_url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
        models_url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models",
        usage_url: None,
        env_var: Some("DASHSCOPE_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "minimax",
        name: "MiniMax",
        base_url: "https://api.minimax.io/v1",
        models_url: "https://api.minimax.io/v1/models",
        usage_url: None,
        env_var: Some("MINIMAX_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "novita",
        name: "Novita AI",
        base_url: "https://api.novita.ai/openai",
        models_url: "https://api.novita.ai/openai/models",
        usage_url: None,
        env_var: Some("NOVITA_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "zai",
        name: "Z.AI (GLM)",
        base_url: "https://api.z.ai/api/paas/v4",
        models_url: "https://api.z.ai/api/paas/v4/models",
        usage_url: None,
        env_var: Some("ZAI_API_KEY"),
        custom: false,
    },
    ProviderPreset {
        id: "huggingface",
        name: "Hugging Face Router",
        base_url: "https://router.huggingface.co/v1",
        models_url: "https://router.huggingface.co/v1/models",
        usage_url: None,
        env_var: Some("HF_TOKEN"),
        custom: false,
    },
    ProviderPreset {
        id: "custom",
        name: "Otro (OpenAI compatible)",
        base_url: "",
        models_url: "",
        usage_url: None,
        env_var: None,
        custom: true,
    },
];

pub fn find(id: &str) -> Option<&'static ProviderPreset> {
    PRESETS.iter().find(|preset| preset.id == id)
}

pub fn default_preset() -> &'static ProviderPreset {
    &PRESETS[0]
}

pub fn resolve(
    settings: &SettingsRepo,
    preset: &'static ProviderPreset,
) -> Result<ProviderConfig, AppError> {
    let custom_base = settings
        .get(config::SETTING_COACH_BASE_URL)?
        .unwrap_or_default()
        .trim()
        .trim_end_matches('/')
        .to_string();
    let base_url = if preset.custom {
        custom_base
    } else {
        preset.base_url.to_string()
    };
    let models_url = if preset.custom {
        if base_url.is_empty() {
            String::new()
        } else {
            format!("{base_url}/models")
        }
    } else {
        preset.models_url.to_string()
    };
    Ok(ProviderConfig {
        id: preset.id.to_string(),
        name: preset.name.to_string(),
        base_url,
        models_url,
        usage_url: preset.usage_url.map(str::to_string),
        env_var: preset.env_var.map(str::to_string),
        custom: preset.custom,
    })
}

pub fn active(settings: &SettingsRepo) -> Result<ProviderConfig, AppError> {
    let id = settings
        .get(config::SETTING_COACH_PROVIDER)?
        .unwrap_or_else(|| default_preset().id.to_string());
    let preset = find(&id).unwrap_or_else(default_preset);
    resolve(settings, preset)
}

/// Other names people commonly give the same key. OpenRouter's own docs use
/// `OPENROUTER_API_KEY`, but `OPEN_ROUTER` is common too, and a key under a
/// name the app ignores looked exactly like a broken integration.
fn env_aliases(provider_id: &str) -> &'static [&'static str] {
    match provider_id {
        "openrouter" => &["OPEN_ROUTER", "OPENROUTER_KEY"],
        "nvidia" => &["NVIDIA", "NVIDIA_NIM_API_KEY", "NGC_API_KEY", "NVIDIA_KEY"],
        // One OpenCode account key works on Zen and Go.
        "opencode" => &["OPENCODE", "OPENCODE_GO"],
        "google" => &["GOOGLE_API_KEY"],
        "anthropic" => &["CLAUDE_API_KEY"],
        _ => &[],
    }
}

/// Every environment variable checked for a provider, primary name first.
pub fn env_names(provider_id: &str) -> Vec<&'static str> {
    let Some(preset) = find(provider_id) else {
        return Vec::new();
    };
    preset
        .env_var
        .into_iter()
        .chain(env_aliases(provider_id).iter().copied())
        .collect()
}

pub fn env_key(provider_id: &str) -> Option<String> {
    env_names(provider_id).into_iter().find_map(|var| {
        std::env::var(var)
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn presets_have_unique_ids_and_usable_urls() {
        let mut ids = HashSet::new();
        for preset in PRESETS {
            assert!(ids.insert(preset.id), "duplicate provider id {}", preset.id);
            if preset.custom {
                continue;
            }
            assert!(
                preset.base_url.starts_with("http"),
                "{} base URL is invalid",
                preset.id
            );
            assert!(
                preset.models_url.starts_with("http"),
                "{} models URL is invalid",
                preset.id
            );
        }
        assert!(ids.contains("nvidia"));
        assert!(ids.contains("openai"));
        assert!(ids.contains("custom"));
    }

    #[test]
    fn env_names_put_the_documented_variable_first() {
        assert_eq!(
            env_names("openrouter"),
            vec!["OPENROUTER_API_KEY", "OPEN_ROUTER", "OPENROUTER_KEY"]
        );
        assert_eq!(env_names("nvidia")[0], "NVIDIA_API_KEY");
        assert!(env_names("nvidia").contains(&"NVIDIA"));
        assert!(env_names("opencode").contains(&"OPENCODE_GO"));
        assert!(env_names("custom").is_empty());
        assert!(env_names("missing").is_empty());
    }
}

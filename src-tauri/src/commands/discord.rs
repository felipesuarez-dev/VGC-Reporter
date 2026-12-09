use crate::services::discord_presence::{DiscordPresence, DiscordStatus};
use tauri::State;

/// Shows `details` (a generic screen label such as "Armando un equipo") in
/// the user's Discord activity, or clears it with `None`.
#[tauri::command]
pub fn discord_set_activity(
    presence: State<'_, DiscordPresence>,
    details: Option<String>,
    github_label: Option<String>,
    download_label: Option<String>,
) -> DiscordStatus {
    presence.update(
        details.as_deref(),
        DiscordPresence::configured_id(),
        (
            github_label.as_deref().unwrap_or(""),
            download_label.as_deref().unwrap_or(""),
        ),
    )
}

/// Whether this build carries a Discord application id (Settings explains
/// what is missing instead of showing a switch that does nothing).
#[tauri::command]
pub fn discord_configured() -> bool {
    !DiscordPresence::configured_id().is_empty()
}

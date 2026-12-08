use crate::services::discord_presence::{DiscordPresence, DiscordStatus};
use tauri::State;

/// Shows `details` (a generic screen label such as "Armando un equipo") in
/// the user's Discord activity, or clears it with `None`.
#[tauri::command]
pub fn discord_set_activity(
    presence: State<'_, DiscordPresence>,
    details: Option<String>,
) -> DiscordStatus {
    presence.update(details.as_deref(), DiscordPresence::configured_id())
}

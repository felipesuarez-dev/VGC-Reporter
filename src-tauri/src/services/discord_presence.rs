//! Discord Rich Presence (desktop only): shows the app's logo and the screen
//! in use under the user's Discord activity. Discord closed or missing is not
//! an error; the next update tries to connect again.

use serde::Serialize;
use ts_rs::TS;

/// What the frontend learns after an update.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
#[serde(rename_all = "snake_case")]
pub enum DiscordStatus {
    /// The activity is shown.
    Active,
    /// Presence turned off or cleared.
    Cleared,
    /// No application id configured in this build.
    NotConfigured,
    /// Discord is not running (or not reachable); retried on the next update.
    Unavailable,
    /// Not supported on this platform (Android).
    Unsupported,
}

/// Screen names map to fixed, generic texts on the frontend; nothing private
/// (team names, notes) is ever sent.
pub fn sanitize(text: &str) -> String {
    text.chars().filter(|c| !c.is_control()).take(120).collect()
}

/// Discord accepts button labels of 1–32 characters.
pub fn button_label(text: &str) -> String {
    sanitize(text).trim().chars().take(32).collect()
}

#[cfg(not(target_os = "android"))]
mod desktop {
    use super::{button_label, sanitize, DiscordStatus};
    use crate::config::{DISCORD_APP_ID, PROJECT_DOWNLOAD_URL, PROJECT_REPO_URL};
    use discord_rich_presence::activity::{Activity, Assets, Button, Timestamps};
    use discord_rich_presence::{DiscordIpc, DiscordIpcClient};
    use std::sync::Mutex;

    #[derive(Default)]
    pub struct DiscordPresence {
        client: Mutex<Option<DiscordIpcClient>>,
        started: Mutex<Option<i64>>,
    }

    impl DiscordPresence {
        /// `labels`: texts of the GitHub and download buttons, in the app
        /// language; the buttons are hidden when they are empty.
        pub fn update(
            &self,
            details: Option<&str>,
            app_id: &str,
            labels: (&str, &str),
        ) -> DiscordStatus {
            if app_id.is_empty() {
                return DiscordStatus::NotConfigured;
            }
            let Ok(mut guard) = self.client.lock() else {
                return DiscordStatus::Unavailable;
            };
            let Some(details) = details else {
                if let Some(client) = guard.as_mut() {
                    let _ = client.clear_activity();
                }
                return DiscordStatus::Cleared;
            };
            if guard.is_none() {
                let mut client = DiscordIpcClient::new(app_id);
                if let Err(error) = client.connect() {
                    tracing::debug!(%error, "discord not reachable");
                    return DiscordStatus::Unavailable;
                }
                tracing::info!("discord presence connected");
                *guard = Some(client);
            }
            let start = *self
                .started
                .lock()
                .map(|mut s| *s.get_or_insert_with(|| chrono::Utc::now().timestamp()))
                .as_ref()
                .unwrap_or(&0);
            let text = sanitize(details);
            let (github, download) = (button_label(labels.0), button_label(labels.1));
            let mut buttons = Vec::new();
            if !github.is_empty() {
                buttons.push(Button::new(github.as_str(), PROJECT_REPO_URL));
            }
            if !download.is_empty() {
                buttons.push(Button::new(download.as_str(), PROJECT_DOWNLOAD_URL));
            }
            let mut activity = Activity::new()
                .details(text.as_str())
                .assets(Assets::new().large_image("logo").large_text("VGC Reporter"))
                .timestamps(Timestamps::new().start(start));
            if !buttons.is_empty() {
                activity = activity.buttons(buttons);
            }
            let client = guard.as_mut().expect("connected above");
            match client.set_activity(activity) {
                Ok(()) => DiscordStatus::Active,
                Err(error) => {
                    // The pipe dies when Discord restarts; reconnect next time.
                    tracing::debug!(%error, "discord presence lost");
                    let _ = client.close();
                    *guard = None;
                    DiscordStatus::Unavailable
                }
            }
        }

        pub fn configured_id() -> &'static str {
            DISCORD_APP_ID
        }
    }
}

#[cfg(not(target_os = "android"))]
pub use desktop::DiscordPresence;

#[cfg(target_os = "android")]
#[derive(Default)]
pub struct DiscordPresence;

#[cfg(target_os = "android")]
impl DiscordPresence {
    pub fn update(
        &self,
        _details: Option<&str>,
        _app_id: &str,
        _labels: (&str, &str),
    ) -> DiscordStatus {
        DiscordStatus::Unsupported
    }

    pub fn configured_id() -> &'static str {
        ""
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn texts_are_trimmed_and_cleaned() {
        assert_eq!(sanitize("Armando\n un equipo"), "Armando un equipo");
        assert_eq!(sanitize(&"x".repeat(300)).len(), 120);
        assert_eq!(button_label(&"y".repeat(40)).len(), 32);
    }

    #[test]
    fn without_an_app_id_nothing_connects() {
        let presence = DiscordPresence::default();
        let status = presence.update(Some("Laboratorio"), "", ("GitHub", "Descargar"));
        assert!(matches!(
            status,
            DiscordStatus::NotConfigured | DiscordStatus::Unsupported
        ));
    }
}

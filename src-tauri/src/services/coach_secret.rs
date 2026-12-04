//! Per-provider API-key storage for the Coach.
//!
//! Desktop tries the OS keychain (Windows Credential Manager / macOS Keychain
//! / Linux Secret Service) with one entry per provider. Android, and any
//! desktop where the keychain is unavailable, uses a private app-data file per
//! provider. Keys are never returned to the frontend nor written to logs.

use crate::error::AppError;
use std::path::{Path, PathBuf};

const SERVICE: &str = "com.pumasoft.vgcreporter";

pub struct SecretVault {
    dir: PathBuf,
}

impl SecretVault {
    pub fn new(app_data_dir: &Path) -> Result<Self, AppError> {
        let dir = app_data_dir.join("secrets");
        std::fs::create_dir_all(&dir)?;
        Ok(Self { dir })
    }

    fn safe_id(provider: &str) -> String {
        provider
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                    c
                } else {
                    '_'
                }
            })
            .collect()
    }

    fn path(&self, provider: &str) -> PathBuf {
        self.dir.join(format!("{}.key", Self::safe_id(provider)))
    }

    #[cfg(not(target_os = "android"))]
    fn keyring(provider: &str) -> Result<keyring::Entry, AppError> {
        keyring::Entry::new(SERVICE, &Self::safe_id(provider))
            .map_err(|e| AppError::Internal(format!("keychain: {e}")))
    }

    fn read_file(&self, provider: &str) -> Result<Option<String>, AppError> {
        match std::fs::read_to_string(self.path(provider)) {
            Ok(value) if !value.trim().is_empty() => Ok(Some(value.trim().to_string())),
            Ok(_) => Ok(None),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(AppError::Io(error)),
        }
    }

    fn write_file(&self, provider: &str, key: &str) -> Result<(), AppError> {
        let path = self.path(provider);
        std::fs::write(&path, key.trim())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mut permissions = std::fs::metadata(&path)?.permissions();
            permissions.set_mode(0o600);
            std::fs::set_permissions(&path, permissions)?;
        }
        Ok(())
    }

    fn remove_file(&self, provider: &str) -> Result<(), AppError> {
        match std::fs::remove_file(self.path(provider)) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(AppError::Io(error)),
        }
    }

    /// Reads the key and its store in one pass. Status queries iterate over the
    /// whole provider catalog, so avoiding a second keychain call matters.
    pub fn read(&self, provider: &str) -> Result<(Option<String>, &'static str), AppError> {
        #[cfg(not(target_os = "android"))]
        {
            if let Ok(entry) = Self::keyring(provider) {
                match entry.get_password() {
                    Ok(value) if !value.trim().is_empty() => {
                        return Ok((Some(value.trim().to_string()), "keychain"))
                    }
                    Ok(_) => {}
                    Err(keyring::Error::NoEntry) => {}
                    Err(error) => {
                        tracing::warn!(provider, %error, "keychain read failed; trying private file")
                    }
                }
            }
        }
        let value = self.read_file(provider)?;
        if value.is_some() {
            Ok((value, "file"))
        } else {
            Ok((None, "none"))
        }
    }

    pub fn get(&self, provider: &str) -> Result<Option<String>, AppError> {
        Ok(self.read(provider)?.0)
    }

    pub fn set(&self, provider: &str, key: &str) -> Result<(), AppError> {
        let trimmed = key.trim();
        if trimmed.is_empty() {
            return Err(AppError::Validation("La API key está vacía.".into()));
        }
        #[cfg(not(target_os = "android"))]
        {
            if let Ok(entry) = Self::keyring(provider) {
                if entry.set_password(trimmed).is_ok() {
                    let _ = self.remove_file(provider);
                    return Ok(());
                }
            }
            tracing::warn!(provider, "keychain write failed; using the private file");
        }
        self.write_file(provider, trimmed)
    }

    pub fn delete(&self, provider: &str) -> Result<(), AppError> {
        #[cfg(not(target_os = "android"))]
        {
            if let Ok(entry) = Self::keyring(provider) {
                match entry.delete_credential() {
                    Ok(()) | Err(keyring::Error::NoEntry) => {}
                    Err(error) => {
                        tracing::warn!(provider, %error, "keychain delete failed")
                    }
                }
            }
        }
        self.remove_file(provider)
    }

    pub fn kind(&self, provider: &str) -> &'static str {
        self.read(provider)
            .map(|(_, store)| store)
            .unwrap_or("none")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "vgc-secret-test-{}-{}",
            std::process::id(),
            rand::random::<u16>()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn file_round_trips_per_provider() {
        let dir = temp_dir();
        let vault = SecretVault::new(&dir).unwrap();
        assert_eq!(vault.read_file("openai").unwrap(), None);
        vault.write_file("openai", "sk-test-123").unwrap();
        vault.write_file("groq", "gsk-test-456").unwrap();
        assert_eq!(
            vault.read_file("openai").unwrap().as_deref(),
            Some("sk-test-123")
        );
        assert_eq!(
            vault.read_file("groq").unwrap().as_deref(),
            Some("gsk-test-456")
        );
        vault.remove_file("openai").unwrap();
        assert_eq!(vault.read_file("openai").unwrap(), None);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn provider_ids_are_sanitized_for_paths() {
        assert_eq!(SecretVault::safe_id("opencode-go"), "opencode-go");
        assert_eq!(SecretVault::safe_id("my provider/../x"), "my_provider____x");
    }
}

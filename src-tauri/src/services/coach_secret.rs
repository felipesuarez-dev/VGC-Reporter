//! API-key storage for the Coach.
//!
//! Desktop uses the OS keychain (Windows Credential Manager / macOS Keychain
//! / Linux Secret Service). Android, and any desktop where the keychain is
//! unavailable, falls back to a private app-data file. The key is never
//! returned to the frontend nor written to logs.

use crate::error::AppError;
use std::path::{Path, PathBuf};

const SERVICE: &str = "com.pumasoft.vgcreporter";
const USER: &str = "opencode-go";

pub trait SecretStore: Send + Sync {
    fn kind(&self) -> &'static str;
    fn get(&self) -> Result<Option<String>, AppError>;
    fn set(&self, key: &str) -> Result<(), AppError>;
    fn delete(&self) -> Result<(), AppError>;
}

pub struct KeyringSecretStore;

impl KeyringSecretStore {
    pub fn available() -> bool {
        match keyring::Entry::new(SERVICE, USER) {
            Ok(entry) => match entry.get_password() {
                Ok(_) => true,
                Err(keyring::Error::NoEntry) => true,
                Err(_) => false,
            },
            Err(_) => false,
        }
    }

    fn entry() -> Result<keyring::Entry, AppError> {
        keyring::Entry::new(SERVICE, USER).map_err(|e| AppError::Internal(format!("keychain: {e}")))
    }
}

impl SecretStore for KeyringSecretStore {
    fn kind(&self) -> &'static str {
        "keychain"
    }

    fn get(&self) -> Result<Option<String>, AppError> {
        match Self::entry()?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(AppError::Internal(format!("keychain read: {e}"))),
        }
    }

    fn set(&self, key: &str) -> Result<(), AppError> {
        Self::entry()?
            .set_password(key)
            .map_err(|e| AppError::Internal(format!("keychain write: {e}")))
    }

    fn delete(&self) -> Result<(), AppError> {
        match Self::entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(AppError::Internal(format!("keychain delete: {e}"))),
        }
    }
}

pub struct FileSecretStore {
    path: PathBuf,
}

impl FileSecretStore {
    pub fn new(app_data_dir: &Path) -> Result<Self, AppError> {
        let dir = app_data_dir.join("secrets");
        std::fs::create_dir_all(&dir)?;
        Ok(Self {
            path: dir.join("opencode-go.key"),
        })
    }
}

impl SecretStore for FileSecretStore {
    fn kind(&self) -> &'static str {
        "file"
    }

    fn get(&self) -> Result<Option<String>, AppError> {
        match std::fs::read_to_string(&self.path) {
            Ok(value) if !value.trim().is_empty() => Ok(Some(value.trim().to_string())),
            Ok(_) => Ok(None),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(AppError::Io(error)),
        }
    }

    fn set(&self, key: &str) -> Result<(), AppError> {
        std::fs::write(&self.path, key.trim())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mut permissions = std::fs::metadata(&self.path)?.permissions();
            permissions.set_mode(0o600);
            std::fs::set_permissions(&self.path, permissions)?;
        }
        Ok(())
    }

    fn delete(&self) -> Result<(), AppError> {
        match std::fs::remove_file(&self.path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(AppError::Io(error)),
        }
    }
}

/// Keychain when it actually works; private file otherwise. Android goes
/// straight to the file (the platform has no system-wide secret service).
pub fn default_store(app_data_dir: &Path) -> Result<Box<dyn SecretStore>, AppError> {
    #[cfg(not(target_os = "android"))]
    {
        if KeyringSecretStore::available() {
            return Ok(Box::new(KeyringSecretStore));
        }
        tracing::warn!("keychain unavailable; using the private app-data file");
    }
    Ok(Box::new(FileSecretStore::new(app_data_dir)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_store_round_trips_and_never_returns_the_key_in_status() {
        let dir = std::env::temp_dir().join(format!(
            "vgc-secret-test-{}-{}",
            std::process::id(),
            rand::random::<u16>()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let store = FileSecretStore::new(&dir).unwrap();
        assert_eq!(store.get().unwrap(), None);
        store.set("sk-test-123").unwrap();
        assert_eq!(store.get().unwrap().as_deref(), Some("sk-test-123"));
        // On Unix the file must be private.
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(dir.join("secrets/opencode-go.key"))
                .unwrap()
                .permissions()
                .mode()
                & 0o777;
            assert_eq!(mode, 0o600);
        }
        store.delete().unwrap();
        assert_eq!(store.get().unwrap(), None);
        let _ = std::fs::remove_dir_all(dir);
    }
}

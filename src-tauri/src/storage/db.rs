use crate::error::AppError;
use r2d2_sqlite::SqliteConnectionManager;
use rusqlite::Connection;
use std::path::Path;

pub type DbPool = r2d2::Pool<SqliteConnectionManager>;

const MIGRATION_001: &str = include_str!("migrations/001_init.sql");
const MIGRATION_002: &str = include_str!("migrations/002_clear_pikalytics_cache.sql");
const MIGRATION_003: &str = include_str!("migrations/003_invalidate_meta_and_labmaus_cache.sql");
const MIGRATION_004: &str = include_str!("migrations/004_basculegion_data_migration.sql");
const MIGRATION_005: &str = include_str!("migrations/005_team_member_competitive_fields.sql");
const MIGRATION_006: &str = include_str!("migrations/006_basculegion_revert_to_bare.sql");
const MIGRATION_007: &str = include_str!("migrations/007_regulation_mc.sql");
const MIGRATION_008: &str = include_str!("migrations/008_champions_stat_points.sql");
const MIGRATION_009: &str = include_str!("migrations/009_coach.sql");
const MIGRATION_010: &str = include_str!("migrations/010_team_favorite.sql");

pub fn init_pool(db_path: &Path) -> Result<DbPool, AppError> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(AppError::from)?;
    }
    let manager = SqliteConnectionManager::file(db_path).with_init(|c| {
        c.pragma_update(None, "journal_mode", "WAL")?;
        c.pragma_update(None, "foreign_keys", "ON")?;
        Ok(())
    });
    let pool = r2d2::Pool::builder()
        .max_size(8)
        .build(manager)
        .map_err(|e| AppError::Internal(format!("db pool: {e}")))?;

    let conn = pool.get().map_err(|e| AppError::Internal(e.to_string()))?;
    conn.execute_batch(MIGRATION_001)?;
    conn.execute_batch(MIGRATION_002)?;
    conn.execute_batch(MIGRATION_003)?;
    conn.execute_batch(MIGRATION_004)?;

    // Migration 005 is `ALTER TABLE ADD COLUMN`, which SQLite does NOT support
    // with `IF NOT EXISTS`. If the user already booted a prior version that
    // applied this migration, running it again throws "duplicate column name:
    // level" and the whole `init_pool` call returns Err — which aborts the
    // Tauri setup hook and makes the app open-and-close. Guard with a probe
    // on the first column the migration adds; if it's there, the rest must
    // be too (the migration is a single transaction block).
    if !column_exists(&conn, "team_members", "level")? {
        conn.execute_batch(MIGRATION_005)?;
    }

    // Migration 006 reverts the Basculegion-M mapping that 004 introduced;
    // it's UPDATE ... WHERE so naturally idempotent (idempotent on every boot).
    conn.execute_batch(MIGRATION_006)?;
    conn.execute_batch(MIGRATION_007)?;
    if !column_exists(&conn, "teams", "build_mode")? {
        conn.execute_batch(MIGRATION_008)?;
    }
    conn.execute_batch(MIGRATION_009)?;
    if !column_exists(&conn, "teams", "favorite")? {
        conn.execute_batch(MIGRATION_010)?;
    }

    Ok(pool)
}

/// Returns true when `table` has a column named `column`.
///
/// Used to make non-idempotent `ALTER TABLE ADD COLUMN` migrations safe on
/// subsequent boots. SQLite has no `ADD COLUMN IF NOT EXISTS`, so any future
/// migration that adds columns MUST follow the same pattern: read
/// `pragma_table_info` and only run the migration if the new column is
/// missing.
fn column_exists(conn: &Connection, table: &str, column: &str) -> Result<bool, AppError> {
    let sql = format!("PRAGMA table_info(\"{}\")", table);
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([], |row| row.get::<_, String>(1))?;
    for row in rows {
        if row? == column {
            return Ok(true);
        }
    }
    Ok(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_apply_twice_on_a_fresh_db() {
        // Every migration runs on every boot with no version tracker (Regla 2),
        // so each one must survive re-execution. v0.4.0 shipped a DELETE
        // against a `cache` table that never existed and bricked startup on
        // every platform, including fresh installs.
        let path =
            std::env::temp_dir().join(format!("vgc-migration-test-{}.sqlite", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let pool = init_pool(&path).expect("first boot migrates a fresh db");
        drop(pool);
        init_pool(&path).expect("second boot re-runs every migration");
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn favorites_are_listed_first_and_starring_keeps_the_order_otherwise() {
        use crate::domain::format::Format;
        use crate::domain::team::{Team, TeamMember};
        use crate::storage::team_repo::TeamRepo;
        let path =
            std::env::temp_dir().join(format!("vgc-favorite-test-{}.sqlite", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let repo = TeamRepo::new(init_pool(&path).expect("pool"));
        let team = |name: &str| Team {
            id: None,
            name: name.into(),
            format: Format::mc(),
            build_mode: Default::default(),
            notes: None,
            favorite: false,
            members: (0..6)
                .map(|i| TeamMember::empty(format!("pkm{i}")))
                .collect(),
            created_at: None,
            updated_at: None,
        };
        let first = repo.save(&team("old")).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        repo.save(&team("new")).unwrap();
        let names = |repo: &TeamRepo| {
            repo.list()
                .unwrap()
                .into_iter()
                .map(|t| t.name)
                .collect::<Vec<_>>()
        };
        assert_eq!(names(&repo), ["new", "old"]);
        repo.set_favorite(first, true).unwrap();
        assert_eq!(names(&repo), ["old", "new"]);
        assert!(repo.get(first).unwrap().unwrap().favorite);
        assert!(repo.set_favorite(9_999, true).is_err());
        let _ = std::fs::remove_file(&path);
    }
}

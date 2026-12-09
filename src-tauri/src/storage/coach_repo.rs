use crate::domain::coach::{CoachConversation, CoachConversationDetail, CoachMessage};
use crate::error::AppError;
use crate::storage::db::DbPool;
use chrono::Utc;
use rusqlite::params;

pub struct CoachRepo {
    pool: DbPool,
}

impl CoachRepo {
    pub fn new(pool: DbPool) -> Self {
        Self { pool }
    }

    fn conn(
        &self,
    ) -> Result<r2d2::PooledConnection<r2d2_sqlite::SqliteConnectionManager>, AppError> {
        self.pool
            .get()
            .map_err(|e| AppError::Internal(e.to_string()))
    }

    pub fn list(&self) -> Result<Vec<CoachConversation>, AppError> {
        let conn = self.conn()?;
        let mut stmt = conn.prepare(
            "SELECT id, title, model, effort, team_json, created_at, updated_at
             FROM coach_conversations ORDER BY updated_at DESC",
        )?;
        let rows = stmt.query_map([], row_to_conversation)?;
        let mut out = Vec::new();
        for row in rows {
            out.push(row?);
        }
        Ok(out)
    }

    pub fn create(
        &self,
        model: &str,
        effort: Option<&str>,
        team_json: Option<&str>,
    ) -> Result<CoachConversation, AppError> {
        let id = format!("c{:x}", rand::random::<u128>());
        let now = Utc::now().to_rfc3339();
        let conn = self.conn()?;
        conn.execute(
            "INSERT INTO coach_conversations (id, title, model, effort, team_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
            params![id, "Nueva conversación", model, effort, team_json, now],
        )?;
        drop(conn);
        self.get(&id)?
            .map(|detail| detail.conversation)
            .ok_or_else(|| AppError::Internal("conversation vanished after insert".into()))
    }

    pub fn rename(&self, id: &str, title: &str) -> Result<CoachConversation, AppError> {
        let now = Utc::now().to_rfc3339();
        let conn = self.conn()?;
        conn.execute(
            "UPDATE coach_conversations SET title=?1, updated_at=?2 WHERE id=?3",
            params![title.trim(), now, id],
        )?;
        drop(conn);
        self.get(id)?
            .map(|detail| detail.conversation)
            .ok_or_else(|| AppError::NotFound(format!("conversation {id}")))
    }

    /// The team the conversation works on (the one the Coach last built or
    /// the user saved), restored when the conversation is reopened.
    pub fn set_team(&self, id: &str, team_json: &str) -> Result<(), AppError> {
        let conn = self.conn()?;
        let changed = conn.execute(
            "UPDATE coach_conversations SET team_json=?1 WHERE id=?2",
            params![team_json, id],
        )?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("conversation {id}")));
        }
        Ok(())
    }

    pub fn update_settings(
        &self,
        id: &str,
        model: &str,
        effort: Option<&str>,
        team_json: Option<&str>,
    ) -> Result<(), AppError> {
        let now = Utc::now().to_rfc3339();
        let conn = self.conn()?;
        conn.execute(
            "UPDATE coach_conversations SET model=?1, effort=?2, team_json=?3, updated_at=?4 WHERE id=?5",
            params![model, effort, team_json, now, id],
        )?;
        Ok(())
    }

    pub fn touch(&self, id: &str) -> Result<(), AppError> {
        let now = Utc::now().to_rfc3339();
        let conn = self.conn()?;
        conn.execute(
            "UPDATE coach_conversations SET updated_at=?1 WHERE id=?2",
            params![now, id],
        )?;
        Ok(())
    }

    pub fn delete(&self, id: &str) -> Result<(), AppError> {
        let conn = self.conn()?;
        conn.execute("DELETE FROM coach_conversations WHERE id=?1", params![id])?;
        Ok(())
    }

    /// Deletes `message_id` and every later message of the conversation: an
    /// edited prompt replaces the turn it edits and everything that followed.
    pub fn truncate_from(&self, conversation_id: &str, message_id: i64) -> Result<usize, AppError> {
        let conn = self.conn()?;
        let removed = conn.execute(
            "DELETE FROM coach_messages WHERE conversation_id=?1 AND id>=?2",
            params![conversation_id, message_id],
        )?;
        Ok(removed)
    }

    pub fn get(&self, id: &str) -> Result<Option<CoachConversationDetail>, AppError> {
        let conn = self.conn()?;
        let conversation = conn
            .query_row(
                "SELECT id, title, model, effort, team_json, created_at, updated_at
                 FROM coach_conversations WHERE id=?1",
                params![id],
                row_to_conversation,
            )
            .ok();
        let Some(conversation) = conversation else {
            return Ok(None);
        };
        let mut stmt = conn.prepare(
            "SELECT id, conversation_id, role, content, reasoning, tool_calls_json,
                    tool_call_id, name, usage_json, created_at
             FROM coach_messages WHERE conversation_id=?1 ORDER BY id ASC",
        )?;
        let rows = stmt.query_map(params![id], |row| {
            Ok(CoachMessage {
                id: row.get(0)?,
                conversation_id: row.get(1)?,
                role: row.get(2)?,
                content: row.get(3)?,
                reasoning: row.get(4)?,
                tool_calls_json: row.get(5)?,
                tool_call_id: row.get(6)?,
                name: row.get(7)?,
                usage_json: row.get(8)?,
                created_at: row.get(9)?,
            })
        })?;
        let mut messages = Vec::new();
        for row in rows {
            messages.push(row?);
        }
        Ok(Some(CoachConversationDetail {
            conversation,
            messages,
        }))
    }

    #[allow(clippy::too_many_arguments)]
    pub fn append(
        &self,
        conversation_id: &str,
        role: &str,
        content: &str,
        reasoning: Option<&str>,
        tool_calls_json: Option<&str>,
        tool_call_id: Option<&str>,
        name: Option<&str>,
        usage_json: Option<&str>,
    ) -> Result<CoachMessage, AppError> {
        let now = Utc::now().to_rfc3339();
        let conn = self.conn()?;
        conn.execute(
            "INSERT INTO coach_messages
             (conversation_id, role, content, reasoning, tool_calls_json, tool_call_id, name, usage_json, created_at)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            params![
                conversation_id,
                role,
                content,
                reasoning,
                tool_calls_json,
                tool_call_id,
                name,
                usage_json,
                now
            ],
        )?;
        let id = conn.last_insert_rowid();
        conn.execute(
            "UPDATE coach_conversations SET updated_at=?1 WHERE id=?2",
            params![now, conversation_id],
        )?;
        Ok(CoachMessage {
            id,
            conversation_id: conversation_id.to_string(),
            role: role.to_string(),
            content: content.to_string(),
            reasoning: reasoning.map(str::to_string),
            tool_calls_json: tool_calls_json.map(str::to_string),
            tool_call_id: tool_call_id.map(str::to_string),
            name: name.map(str::to_string),
            usage_json: usage_json.map(str::to_string),
            created_at: now,
        })
    }
}

fn row_to_conversation(row: &rusqlite::Row<'_>) -> rusqlite::Result<CoachConversation> {
    Ok(CoachConversation {
        id: row.get(0)?,
        title: row.get(1)?,
        model: row.get(2)?,
        effort: row.get(3)?,
        team_json: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::init_pool;

    fn repo() -> (CoachRepo, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!(
            "vgc-coach-test-{}-{}.sqlite",
            std::process::id(),
            rand::random::<u16>()
        ));
        let _ = std::fs::remove_file(&path);
        let pool = init_pool(&path).expect("db");
        (CoachRepo::new(pool), path)
    }

    #[test]
    fn the_conversation_keeps_the_latest_team() {
        let (repo, path) = repo();
        let c = repo
            .create("m", None, Some("{\"name\":\"start\"}"))
            .unwrap();
        repo.set_team(&c.id, "{\"name\":\"built\"}").unwrap();
        let team = repo.get(&c.id).unwrap().unwrap().conversation.team_json;
        assert_eq!(team.as_deref(), Some("{\"name\":\"built\"}"));
        assert!(repo.set_team("missing", "{}").is_err());
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn truncating_removes_the_edited_turn_and_what_followed() {
        let (repo, path) = repo();
        let c = repo.create("m", None, None).unwrap();
        let first = repo
            .append(&c.id, "user", "uno", None, None, None, None, None)
            .unwrap();
        repo.append(&c.id, "assistant", "r1", None, None, None, None, None)
            .unwrap();
        let edited = repo
            .append(&c.id, "user", "dos", None, None, None, None, None)
            .unwrap();
        repo.append(&c.id, "assistant", "r2", None, None, None, None, None)
            .unwrap();
        assert_eq!(repo.truncate_from(&c.id, edited.id).unwrap(), 2);
        let left = repo.get(&c.id).unwrap().unwrap().messages;
        assert_eq!(left.len(), 2);
        assert_eq!(left[0].id, first.id);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn conversations_are_listed_newest_first_and_cascade() {
        let (repo, path) = repo();
        let a = repo.create("model-a", None, None).unwrap();
        let b = repo.create("model-b", Some("high"), None).unwrap();
        repo.append(&b.id, "user", "hello", None, None, None, None, None)
            .unwrap();
        let list = repo.list().unwrap();
        assert_eq!(list[0].id, b.id, "touched conversation must be first");
        assert!(repo.get(&b.id).unwrap().unwrap().messages.len() == 1);
        repo.delete(&b.id).unwrap();
        assert!(repo.get(&b.id).unwrap().is_none());
        repo.delete(&a.id).unwrap();
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn rename_and_settings_round_trip() {
        let (repo, path) = repo();
        let a = repo.create("m", None, None).unwrap();
        repo.rename(&a.id, "  Partidas  ").unwrap();
        repo.update_settings(&a.id, "m2", Some("low"), Some("{}"))
            .unwrap();
        let detail = repo.get(&a.id).unwrap().unwrap();
        assert_eq!(detail.conversation.title, "Partidas");
        assert_eq!(detail.conversation.model, "m2");
        assert_eq!(detail.conversation.effort.as_deref(), Some("low"));
        let _ = std::fs::remove_file(path);
    }
}

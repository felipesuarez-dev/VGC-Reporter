-- 0.10.0: favorite teams pinned at the top of My Teams.
-- Not idempotent on its own (ADD COLUMN): db.rs guards it with column_exists.
ALTER TABLE teams ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;

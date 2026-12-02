
-- JuhudManager New Core
-- Migration 0002: Core entities
--
-- Creates the independent Individual and User Account roots.
-- No credentials, login identifiers, or personal identity documents
-- are stored in these tables. Those belong to dedicated domain services.

CREATE TABLE IF NOT EXISTS individuals (
  individual_id TEXT PRIMARY KEY NOT NULL,
  individual_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (individual_status IN ('ACTIVE', 'MERGED', 'ARCHIVED')),
  merged_into_individual_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by TEXT NOT NULL DEFAULT 'system',
  updated_by TEXT NOT NULL DEFAULT 'system',

  CONSTRAINT fk_individual_merged_into
    FOREIGN KEY (merged_into_individual_id)
    REFERENCES individuals(individual_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CONSTRAINT chk_individual_merge_target
    CHECK (
      (individual_status = 'MERGED' AND merged_into_individual_id IS NOT NULL)
      OR
      (individual_status <> 'MERGED' AND merged_into_individual_id IS NULL)
    ),

  CONSTRAINT chk_individual_not_merged_into_self
    CHECK (
      merged_into_individual_id IS NULL
      OR merged_into_individual_id <> individual_id
    )
);

CREATE INDEX IF NOT EXISTS idx_individuals_status
  ON individuals(individual_status);

CREATE INDEX IF NOT EXISTS idx_individuals_merged_into
  ON individuals(merged_into_individual_id)
  WHERE merged_into_individual_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_accounts (
  user_id TEXT PRIMARY KEY NOT NULL,
  account_status TEXT NOT NULL DEFAULT 'PENDING_ACTIVATION'
    CHECK (
      account_status IN (
        'PENDING_ACTIVATION',
        'ACTIVE',
        'LIMITED',
        'DISABLED'
      )
    ),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by TEXT NOT NULL DEFAULT 'system',
  updated_by TEXT NOT NULL DEFAULT 'system'
);

CREATE INDEX IF NOT EXISTS idx_user_accounts_status
  ON user_accounts(account_status);

CREATE TRIGGER IF NOT EXISTS trg_individuals_id_immutable
BEFORE UPDATE OF individual_id ON individuals
FOR EACH ROW
WHEN NEW.individual_id <> OLD.individual_id
BEGIN
  SELECT RAISE(ABORT, 'individual_id is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_user_accounts_id_immutable
BEFORE UPDATE OF user_id ON user_accounts
FOR EACH ROW
WHEN NEW.user_id <> OLD.user_id
BEGIN
  SELECT RAISE(ABORT, 'user_id is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_individuals_merged_terminal
BEFORE UPDATE OF individual_status, merged_into_individual_id ON individuals
FOR EACH ROW
WHEN OLD.individual_status = 'MERGED'
 AND (
   NEW.individual_status <> OLD.individual_status
   OR NEW.merged_into_individual_id <> OLD.merged_into_individual_id
 )
BEGIN
  SELECT RAISE(ABORT, 'merged Individual is terminal');
END;

CREATE TRIGGER IF NOT EXISTS trg_individuals_merge_target_insert
BEFORE INSERT ON individuals
FOR EACH ROW
WHEN NEW.merged_into_individual_id IS NOT NULL
 AND EXISTS (
   SELECT 1
   FROM individuals target
   WHERE target.individual_id = NEW.merged_into_individual_id
     AND target.individual_status = 'MERGED'
 )
BEGIN
  SELECT RAISE(ABORT, 'merge target must not be merged');
END;

CREATE TRIGGER IF NOT EXISTS trg_individuals_merge_target_update
BEFORE UPDATE OF individual_status, merged_into_individual_id ON individuals
FOR EACH ROW
WHEN NEW.merged_into_individual_id IS NOT NULL
 AND EXISTS (
   SELECT 1
   FROM individuals target
   WHERE target.individual_id = NEW.merged_into_individual_id
     AND target.individual_status = 'MERGED'
 )
BEGIN
  SELECT RAISE(ABORT, 'merge target must not be merged');
END;

CREATE TRIGGER IF NOT EXISTS trg_individuals_no_delete
BEFORE DELETE ON individuals
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'Individual records cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_user_accounts_no_delete
BEFORE DELETE ON user_accounts
FOR EACH ROW
BEGIN
  SELECT RAISE(ABORT, 'User Account records cannot be deleted');
END;

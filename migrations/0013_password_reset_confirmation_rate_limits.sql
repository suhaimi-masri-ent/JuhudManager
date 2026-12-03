
-- JuhudManager New Core
-- Migration 0013: Password Reset Confirmation Rate Limits

CREATE TABLE IF NOT EXISTS password_reset_confirmation_rate_limits (
  rate_limit_id TEXT PRIMARY KEY NOT NULL,

  scope_type TEXT NOT NULL
    CHECK (scope_type IN ('TOKEN', 'IP')),

  subject_hash TEXT NOT NULL
    CHECK (length(subject_hash) = 64),

  window_started_at TEXT NOT NULL,

  request_count INTEGER NOT NULL DEFAULT 1
    CHECK (request_count >= 1),

  updated_at TEXT NOT NULL,

  CONSTRAINT uq_password_reset_confirmation_rate_limit
    UNIQUE (scope_type, subject_hash)
);

CREATE INDEX IF NOT EXISTS
  idx_password_reset_confirmation_rate_limits_updated
ON password_reset_confirmation_rate_limits(updated_at);

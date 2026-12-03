-- JuhudManager New Core
-- Migration 0014: Login rate limits
-- Dedicated counters; do not reuse password-reset rate-limit tables.

CREATE TABLE IF NOT EXISTS login_rate_limits (
  rate_limit_id TEXT PRIMARY KEY NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('EMAIL', 'IP')),
  subject_hash TEXT NOT NULL CHECK (length(subject_hash) = 64),
  window_started_at TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1 CHECK (request_count >= 1),
  updated_at TEXT NOT NULL,
  CONSTRAINT uq_login_rate_limit_subject UNIQUE (scope_type, subject_hash)
);

CREATE INDEX IF NOT EXISTS idx_login_rate_limits_updated
  ON login_rate_limits(updated_at);

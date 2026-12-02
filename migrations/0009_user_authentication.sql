
-- JuhudManager New Core
-- Migration 0009: User Authentication Foundation
--
-- Passwords and raw session tokens must never be stored in plaintext.
-- Password reset, OTP, MFA and recovery are separate workflows.

-- ============================================================
-- 1. USER CREDENTIALS
-- ============================================================

CREATE TABLE IF NOT EXISTS user_credentials (
  credential_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,

  password_hash TEXT NOT NULL
    CHECK (length(password_hash) BETWEEN 20 AND 1024),

  hash_algorithm TEXT NOT NULL
    CHECK (hash_algorithm IN (
      'ARGON2ID',
      'SCRYPT',
      'PBKDF2_SHA256'
    )),

  hash_parameters_json TEXT NOT NULL
    CHECK (json_valid(hash_parameters_json)),

  credential_version INTEGER NOT NULL DEFAULT 1
    CHECK (credential_version >= 1),

  password_changed_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  updated_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,

  CONSTRAINT uq_user_credentials_user UNIQUE (user_id),

  CONSTRAINT fk_user_credentials_user
    FOREIGN KEY (user_id)
    REFERENCES user_accounts(user_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_user_credentials_updated
  ON user_credentials(updated_at);

CREATE TRIGGER IF NOT EXISTS trg_user_credentials_insert_eligibility
BEFORE INSERT ON user_credentials
FOR EACH ROW
WHEN NOT EXISTS (
  SELECT 1
  FROM user_accounts u
  WHERE u.user_id = NEW.user_id
    AND u.account_status IN ('ACTIVE', 'LIMITED')
)
BEGIN
  SELECT RAISE(ABORT, 'User Account is not eligible for credentials');
END;

CREATE TRIGGER IF NOT EXISTS trg_user_credentials_identity_immutable
BEFORE UPDATE ON user_credentials
FOR EACH ROW
WHEN NEW.credential_id <> OLD.credential_id
  OR NEW.user_id <> OLD.user_id
  OR NEW.created_at <> OLD.created_at
  OR NEW.created_by <> OLD.created_by
  OR NEW.credential_version <> OLD.credential_version + 1
BEGIN
  SELECT RAISE(ABORT, 'Invalid credential update or version');
END;

CREATE TRIGGER IF NOT EXISTS trg_user_credentials_no_delete
BEFORE DELETE ON user_credentials
BEGIN
  SELECT RAISE(ABORT, 'User credentials cannot be deleted');
END;


-- ============================================================
-- 2. USER SESSIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS user_sessions (
  session_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,

  token_hash TEXT NOT NULL UNIQUE
    CHECK (length(token_hash) BETWEEN 32 AND 256),

  credential_version INTEGER NOT NULL
    CHECK (credential_version >= 1),

  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  last_seen_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  idle_expires_at TEXT NOT NULL,
  absolute_expires_at TEXT NOT NULL,

  revoked_at TEXT,
  revocation_reason TEXT,

  ip_hash TEXT,
  user_agent_hash TEXT,

  created_by TEXT NOT NULL,

  CONSTRAINT fk_user_sessions_user
    FOREIGN KEY (user_id)
    REFERENCES user_accounts(user_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CONSTRAINT fk_user_sessions_credential
    FOREIGN KEY (user_id)
    REFERENCES user_credentials(user_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CONSTRAINT chk_user_sessions_expiry
    CHECK (
      idle_expires_at <= absolute_expires_at
      AND created_at <= absolute_expires_at
      AND last_seen_at <= absolute_expires_at
    ),

  CONSTRAINT chk_user_sessions_revocation
    CHECK (
      (revoked_at IS NULL AND revocation_reason IS NULL)
      OR
      (
        revoked_at IS NOT NULL
        AND revocation_reason IS NOT NULL
        AND length(trim(revocation_reason)) > 0
      )
    )
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_created
  ON user_sessions(user_id, created_at);

CREATE INDEX IF NOT EXISTS idx_user_sessions_expiry
  ON user_sessions(idle_expires_at, absolute_expires_at)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_active
  ON user_sessions(user_id, absolute_expires_at)
  WHERE revoked_at IS NULL;

CREATE TRIGGER IF NOT EXISTS trg_user_sessions_insert_eligibility
BEFORE INSERT ON user_sessions
FOR EACH ROW
WHEN NOT EXISTS (
  SELECT 1
  FROM user_accounts u
  JOIN user_credentials c
    ON c.user_id = u.user_id
  WHERE u.user_id = NEW.user_id
    AND u.account_status IN ('ACTIVE', 'LIMITED')
    AND c.credential_version = NEW.credential_version
)
BEGIN
  SELECT RAISE(ABORT, 'User Account or credential is not eligible for session');
END;

CREATE TRIGGER IF NOT EXISTS trg_user_sessions_identity_immutable
BEFORE UPDATE ON user_sessions
FOR EACH ROW
WHEN NEW.session_id <> OLD.session_id
  OR NEW.user_id <> OLD.user_id
  OR NEW.token_hash <> OLD.token_hash
  OR NEW.credential_version <> OLD.credential_version
  OR NEW.created_at <> OLD.created_at
  OR NEW.created_by <> OLD.created_by
  OR NEW.ip_hash IS NOT OLD.ip_hash
  OR NEW.user_agent_hash IS NOT OLD.user_agent_hash
BEGIN
  SELECT RAISE(ABORT, 'Session identity is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_user_sessions_revoked_terminal
BEFORE UPDATE ON user_sessions
FOR EACH ROW
WHEN OLD.revoked_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'Revoked sessions are terminal');
END;

CREATE TRIGGER IF NOT EXISTS trg_user_sessions_revocation_guard
BEFORE UPDATE OF revoked_at, revocation_reason ON user_sessions
FOR EACH ROW
WHEN OLD.revoked_at IS NULL
 AND NEW.revoked_at IS NOT NULL
 AND (
   NEW.revocation_reason IS NULL
   OR length(trim(NEW.revocation_reason)) = 0
 )
BEGIN
  SELECT RAISE(ABORT, 'Session revocation reason is required');
END;

CREATE TRIGGER IF NOT EXISTS trg_user_sessions_no_delete
BEFORE DELETE ON user_sessions
BEGIN
  SELECT RAISE(ABORT, 'User sessions cannot be deleted');
END;


-- ============================================================
-- 3. AUTHENTICATION EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS user_auth_events (
  auth_event_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  session_id TEXT,

  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'CREDENTIAL_CREATED',
      'PASSWORD_CHANGED',
      'SESSION_CREATED',
      'SESSION_RENEWED',
      'SESSION_REVOKED',
      'SESSION_EXPIRED',
      'AUTHENTICATION_SUCCEEDED',
      'AUTHENTICATION_FAILED'
    )),

  actor_type TEXT NOT NULL
    CHECK (actor_type IN (
      'USER',
      'ADMIN',
      'SUPER_ADMIN',
      'SYSTEM',
      'SERVICE'
    )),

  actor_id TEXT,
  reason TEXT,
  request_id TEXT,

  event_data_json TEXT
    CHECK (
      event_data_json IS NULL
      OR json_valid(event_data_json)
    ),

  occurred_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT fk_user_auth_events_user
    FOREIGN KEY (user_id)
    REFERENCES user_accounts(user_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CONSTRAINT fk_user_auth_events_session
    FOREIGN KEY (session_id)
    REFERENCES user_sessions(session_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_user_auth_events_user
  ON user_auth_events(user_id, occurred_at);

CREATE INDEX IF NOT EXISTS idx_user_auth_events_session
  ON user_auth_events(session_id, occurred_at)
  WHERE session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_auth_events_type
  ON user_auth_events(event_type, occurred_at);

CREATE TRIGGER IF NOT EXISTS trg_user_auth_events_no_update
BEFORE UPDATE ON user_auth_events
BEGIN
  SELECT RAISE(ABORT, 'User authentication events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_user_auth_events_no_delete
BEFORE DELETE ON user_auth_events
BEGIN
  SELECT RAISE(ABORT, 'User authentication events are append-only');
END;


-- ============================================================
-- 4. ACCOUNT DISABLE SAFETY
-- ============================================================

CREATE TRIGGER IF NOT EXISTS trg_user_account_disable_requires_revocation
BEFORE UPDATE OF account_status ON user_accounts
FOR EACH ROW
WHEN NEW.account_status = 'DISABLED'
 AND OLD.account_status <> 'DISABLED'
 AND EXISTS (
   SELECT 1
   FROM user_sessions s
   WHERE s.user_id = OLD.user_id
     AND s.revoked_at IS NULL
     AND s.idle_expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     AND s.absolute_expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 )
BEGIN
  SELECT RAISE(ABORT, 'Revoke active sessions before disabling User Account');
END;


-- ============================================================
-- 5. APPLICATION SECURITY REQUIREMENTS
-- ============================================================

-- Application must enforce:
--   * Argon2id password hashing, with current secure parameters.
--   * Minimum password length: 12 characters.
--   * Constant-time password verification.
--   * Cryptographically secure random session tokens.
--   * HMAC-SHA-256 (or stronger keyed digest) for token_hash.
--   * Idle expiry: last_seen_at + 30 minutes.
--   * Absolute expiry: created_at + 12 hours.
--   * Session validation checks account status, credential version,
--     idle expiry, absolute expiry and revocation state.
--   * Session renewal never extends absolute_expires_at.
--   * Password change increments credential_version and revokes
--     existing sessions in the same database transaction.
--   * Authentication failures are rate-limited by the service.
--
-- Password reset, OTP, MFA and recovery remain separate workflows.

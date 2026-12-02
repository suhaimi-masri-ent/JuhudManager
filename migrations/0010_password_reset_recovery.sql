
-- JuhudManager New Core
-- Migration 0010: Password Reset & Recovery Foundation

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  reset_token_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  token_digest TEXT NOT NULL
    CHECK (length(token_digest) BETWEEN 64 AND 256),
  credential_version INTEGER NOT NULL
    CHECK (credential_version >= 1),
  issued_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  revoked_at TEXT,
  revocation_reason TEXT,
  created_by TEXT NOT NULL,

  CONSTRAINT uq_password_reset_token_digest
    UNIQUE (token_digest),

  CONSTRAINT uq_password_reset_token_owner
    UNIQUE (reset_token_id, user_id),

  CONSTRAINT fk_password_reset_token_user
    FOREIGN KEY (user_id)
    REFERENCES user_accounts(user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  CONSTRAINT fk_password_reset_token_credential
    FOREIGN KEY (user_id)
    REFERENCES user_credentials(user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  CONSTRAINT chk_password_reset_token_expiry
    CHECK (expires_at > issued_at),

  CONSTRAINT chk_password_reset_token_state
    CHECK (
      NOT (
        consumed_at IS NOT NULL
        AND revoked_at IS NOT NULL
      )
      AND (
        (revoked_at IS NULL AND revocation_reason IS NULL)
        OR (
          revoked_at IS NOT NULL
          AND revocation_reason IS NOT NULL
          AND length(trim(revocation_reason)) > 0
        )
      )
    ),

  CONSTRAINT chk_password_reset_token_consumed_time
    CHECK (
      consumed_at IS NULL
      OR (
        consumed_at >= issued_at
        AND consumed_at < expires_at
      )
    ),

  CONSTRAINT chk_password_reset_token_revoked_time
    CHECK (
      revoked_at IS NULL
      OR revoked_at >= issued_at
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_password_reset_one_outstanding
  ON password_reset_tokens(user_id)
  WHERE consumed_at IS NULL
    AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expiry
  ON password_reset_tokens(expires_at)
  WHERE consumed_at IS NULL
    AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user
  ON password_reset_tokens(user_id, issued_at);

CREATE TRIGGER IF NOT EXISTS trg_password_reset_insert_eligibility
BEFORE INSERT ON password_reset_tokens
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
  SELECT RAISE(ABORT, 'User Account is not eligible for password recovery');
END;

CREATE TRIGGER IF NOT EXISTS trg_password_reset_identity_immutable
BEFORE UPDATE ON password_reset_tokens
FOR EACH ROW
WHEN NEW.reset_token_id <> OLD.reset_token_id
  OR NEW.user_id <> OLD.user_id
  OR NEW.token_digest <> OLD.token_digest
  OR NEW.credential_version <> OLD.credential_version
  OR NEW.issued_at <> OLD.issued_at
  OR NEW.expires_at <> OLD.expires_at
  OR NEW.created_by <> OLD.created_by
BEGIN
  SELECT RAISE(ABORT, 'Password reset token identity is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_password_reset_consume_guard
BEFORE UPDATE OF consumed_at ON password_reset_tokens
FOR EACH ROW
WHEN OLD.consumed_at IS NULL
 AND NEW.consumed_at IS NOT NULL
 AND (
   OLD.revoked_at IS NOT NULL
   OR NEW.consumed_at < OLD.issued_at
   OR NEW.consumed_at >= OLD.expires_at
   OR strftime('%Y-%m-%dT%H:%M:%fZ', 'now') >= OLD.expires_at
   OR NOT EXISTS (
     SELECT 1
     FROM user_accounts u
     JOIN user_credentials c
       ON c.user_id = u.user_id
     WHERE u.user_id = OLD.user_id
       AND u.account_status IN ('ACTIVE', 'LIMITED')
       AND c.credential_version = OLD.credential_version
   )
 )
BEGIN
  SELECT RAISE(ABORT, 'Password reset token is invalid or expired');
END;

CREATE TRIGGER IF NOT EXISTS trg_password_reset_revoke_guard
BEFORE UPDATE OF revoked_at, revocation_reason ON password_reset_tokens
FOR EACH ROW
WHEN OLD.revoked_at IS NULL
 AND NEW.revoked_at IS NOT NULL
 AND (
   NEW.revoked_at < OLD.issued_at
   OR NEW.revocation_reason IS NULL
   OR length(trim(NEW.revocation_reason)) = 0
 )
BEGIN
  SELECT RAISE(ABORT, 'Password reset revocation reason is required');
END;

CREATE TRIGGER IF NOT EXISTS trg_password_reset_terminal
BEFORE UPDATE ON password_reset_tokens
FOR EACH ROW
WHEN OLD.consumed_at IS NOT NULL
  OR OLD.revoked_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'Password reset token is terminal');
END;

CREATE TRIGGER IF NOT EXISTS trg_password_reset_no_delete
BEFORE DELETE ON password_reset_tokens
BEGIN
  SELECT RAISE(ABORT, 'Password reset tokens cannot be deleted');
END;


CREATE TABLE IF NOT EXISTS password_recovery_events (
  recovery_event_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  reset_token_id TEXT,
  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'RESET_TOKEN_ISSUED',
      'RESET_TOKEN_REVOKED',
      'RESET_TOKEN_CONSUMED',
      'PASSWORD_RESET_COMPLETED',
      'PASSWORD_RESET_REJECTED'
    )),
  actor_type TEXT NOT NULL
    CHECK (actor_type IN (
      'USER', 'ADMIN', 'SUPER_ADMIN', 'SYSTEM', 'SERVICE'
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

  CONSTRAINT fk_password_recovery_event_user
    FOREIGN KEY (user_id)
    REFERENCES user_accounts(user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  CONSTRAINT fk_password_recovery_event_token_owner
    FOREIGN KEY (reset_token_id, user_id)
    REFERENCES password_reset_tokens(reset_token_id, user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_password_recovery_events_user
  ON password_recovery_events(user_id, occurred_at);

CREATE INDEX IF NOT EXISTS idx_password_recovery_events_token
  ON password_recovery_events(reset_token_id, occurred_at)
  WHERE reset_token_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_password_recovery_events_type
  ON password_recovery_events(event_type, occurred_at);

CREATE TRIGGER IF NOT EXISTS trg_password_recovery_events_no_update
BEFORE UPDATE ON password_recovery_events
BEGIN
  SELECT RAISE(ABORT, 'Password recovery events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_password_recovery_events_no_delete
BEFORE DELETE ON password_recovery_events
BEGIN
  SELECT RAISE(ABORT, 'Password recovery events are append-only');
END;


-- Application security requirements:
-- Generate reset tokens using a cryptographically secure random generator.
-- Store only an HMAC-SHA-256 or stronger keyed digest.
-- Keep the HMAC secret outside D1.
-- Never store or log raw reset tokens or passwords.
-- Default token validity: 15 minutes; configurable by application settings.
-- Revoke an existing outstanding token before issuing a replacement.
-- Expired outstanding tokens must be revoked before a replacement is issued.
-- Return generic responses to prevent account enumeration.
-- Apply rate limits to reset requests and token verification.
-- On successful reset, use one database transaction:
--   1. Consume the valid reset token.
--   2. Update password_hash and password_changed_at.
--   3. Increment credential_version by exactly one.
--   4. Revoke all existing user sessions with a reason.
--   5. Insert recovery and authentication audit events.
-- Do not reactivate DISABLED accounts through password recovery.


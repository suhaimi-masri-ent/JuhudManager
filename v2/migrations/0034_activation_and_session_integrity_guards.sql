-- JuhudManager V2
-- Migration 0034: Activation and Session Integrity Guards
--
-- Apply only after the matching application code is ready and tested.
-- Do not apply to V1.

PRAGMA foreign_keys = ON;

-- =========================================================
-- 1. METHOD B ACTIVATION ATTEMPT COUNT
-- =========================================================

CREATE TRIGGER trg_method_b_activation_attempt_increment_guard
BEFORE UPDATE OF attempt_count ON method_b_activation_codes
WHEN NEW.attempt_count <> OLD.attempt_count
 AND (
   NEW.attempt_count <> OLD.attempt_count + 1
   OR OLD.attempt_count >= OLD.max_attempts
 )
BEGIN
  SELECT RAISE(
    ABORT,
    'Activation attempts must increase by exactly one and cannot exceed the limit.'
  );
END;

-- Activation-code records are retained permanently for audit.
CREATE TRIGGER trg_method_b_activation_no_delete
BEFORE DELETE ON method_b_activation_codes
BEGIN
  SELECT RAISE(
    ABORT,
    'Method B activation-code records cannot be deleted.'
  );
END;

-- =========================================================
-- 2. SESSION HARD EXPIRY GUARDS
-- =========================================================

-- Every new session must have an absolute expiry.
CREATE TRIGGER trg_user_session_max_expiry_insert_guard
BEFORE INSERT ON user_sessions
WHEN NEW.max_expires_at IS NULL
  OR NEW.expires_at IS NULL
  OR NEW.expires_at > NEW.max_expires_at
BEGIN
  SELECT RAISE(
    ABORT,
    'Session expiry must not exceed its absolute expiry.'
  );
END;

-- Absolute expiry cannot be extended or removed.
-- Inactivity expiry must never exceed absolute expiry.
CREATE TRIGGER trg_user_session_max_expiry_update_guard
BEFORE UPDATE ON user_sessions
WHEN NEW.max_expires_at IS NULL
  OR NEW.max_expires_at IS NOT OLD.max_expires_at
  OR NEW.expires_at IS NULL
  OR NEW.expires_at > NEW.max_expires_at
BEGIN
  SELECT RAISE(
    ABORT,
    'Session absolute expiry is immutable and inactivity expiry cannot exceed it.'
  );
END;

-- =========================================================
-- 3. INDEX FOR ACTIVE SESSION EXPIRY CHECKS
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_user_sessions_active_expiry
ON user_sessions(expires_at, max_expires_at)
WHERE revoked_at IS NULL;

-- =========================================================
-- END MIGRATION 0034
-- =========================================================

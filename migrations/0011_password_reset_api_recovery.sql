
-- JuhudManager New Core
-- Migration 0011: Password Reset Delivery State
--
-- Migration 0010 already provides reset tokens and recovery events.
-- This migration adds fail-closed email delivery state.
--
-- Existing tokens are treated as SENT for backward compatibility.
-- Every newly inserted token must explicitly start as PENDING.
-- Only PENDING tokens may transition to SENT or FAILED.
-- Only SENT tokens may be consumed.

ALTER TABLE password_reset_tokens
ADD COLUMN delivery_status TEXT NOT NULL DEFAULT 'SENT'
CHECK (
  delivery_status IN ('PENDING', 'SENT', 'FAILED')
);

-- New tokens must explicitly start as PENDING.
-- The SENT default exists only to preserve pre-existing records.

CREATE TRIGGER IF NOT EXISTS
trg_password_reset_delivery_pending_insert
BEFORE INSERT ON password_reset_tokens
FOR EACH ROW
WHEN NEW.delivery_status <> 'PENDING'
BEGIN
  SELECT RAISE(
    ABORT,
    'New password reset tokens must start as PENDING'
  );
END;

-- Delivery status is a one-way transition:
-- PENDING -> SENT
-- PENDING -> FAILED
--
-- SENT and FAILED are terminal delivery states.

CREATE TRIGGER IF NOT EXISTS
trg_password_reset_delivery_status_transition
BEFORE UPDATE OF delivery_status ON password_reset_tokens
FOR EACH ROW
WHEN NEW.delivery_status <> OLD.delivery_status
 AND NOT (
   OLD.delivery_status = 'PENDING'
   AND NEW.delivery_status IN ('SENT', 'FAILED')
 )
BEGIN
  SELECT RAISE(
    ABORT,
    'Invalid password reset delivery status transition'
  );
END;

-- A token may become SENT only while its account remains eligible
-- and its credential version is still current.

CREATE TRIGGER IF NOT EXISTS
trg_password_reset_delivery_sent_guard
BEFORE UPDATE OF delivery_status ON password_reset_tokens
FOR EACH ROW
WHEN OLD.delivery_status = 'PENDING'
 AND NEW.delivery_status = 'SENT'
 AND NOT EXISTS (
   SELECT 1
   FROM user_accounts u
   JOIN user_credentials c
     ON c.user_id = u.user_id
   WHERE u.user_id = OLD.user_id
     AND u.account_status IN ('ACTIVE', 'LIMITED')
     AND c.credential_version = OLD.credential_version
 )
BEGIN
  SELECT RAISE(
    ABORT,
    'User Account is not eligible for password reset delivery'
  );
END;

-- Pending or failed delivery tokens must never be consumed.

CREATE TRIGGER IF NOT EXISTS
trg_password_reset_delivery_consume_guard
BEFORE UPDATE OF consumed_at ON password_reset_tokens
FOR EACH ROW
WHEN OLD.consumed_at IS NULL
 AND NEW.consumed_at IS NOT NULL
 AND OLD.delivery_status <> 'SENT'
BEGIN
  SELECT RAISE(
    ABORT,
    'Password reset email has not been delivered'
  );
END;


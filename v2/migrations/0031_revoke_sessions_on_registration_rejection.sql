
-- JuhudManager V2
-- Migration 0031: Revoke active sessions after registration rejection.
-- Requires migrations 0002 and 0027.
--
-- Rejection must revoke every active session and record a corresponding
-- auth event in the same database transaction as the registration update.

PRAGMA foreign_keys = ON;

CREATE TRIGGER trg_registration_rejection_revoke_sessions
AFTER UPDATE OF registration_status ON user_registration_reviews
WHEN OLD.registration_status = 'PENDING_REVIEW'
 AND NEW.registration_status = 'REJECTED'
BEGIN
  UPDATE user_sessions
  SET
    revoked_at = NEW.reviewed_at,
    revocation_reason = 'SECURITY_ACTION'
  WHERE user_id = NEW.user_id
    AND revoked_at IS NULL;

  INSERT INTO auth_events (
    event_id,
    user_id,
    session_id,
    event_type,
    event_status,
    event_details,
    created_at
  )
  SELECT
    lower(hex(randomblob(16))),
    s.user_id,
    s.session_id,
    'SESSION_REVOKED',
    'SUCCESS',
    json_object(
      'reason', 'REGISTRATION_REJECTED',
      'registrationStatus', NEW.registration_status,
      'revocationReason', 'SECURITY_ACTION'
    ),
    NEW.reviewed_at
  FROM user_sessions s
  WHERE s.user_id = NEW.user_id
    AND s.revoked_at = NEW.reviewed_at
    AND s.revocation_reason = 'SECURITY_ACTION';
END;

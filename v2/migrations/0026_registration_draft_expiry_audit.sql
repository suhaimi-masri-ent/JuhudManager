
-- JuhudManager V2
-- Migration: 0026_registration_draft_expiry_audit.sql
-- Requires migrations 0001-0025.
--
-- Purpose:
-- Record automatic registration draft expiry in audit_logs.
--
-- System-generated events use NULL actor_user_id.
-- No user, identity, or registration history is deleted.

PRAGMA foreign_keys = ON;

CREATE TRIGGER trg_registration_draft_expiry_audit
AFTER UPDATE OF draft_expired_at
ON user_registration_reviews
WHEN OLD.draft_expired_at IS NULL
  AND NEW.draft_expired_at IS NOT NULL
  AND OLD.registration_status = 'AWAITING_EMAIL_VERIFICATION'
  AND NEW.registration_status = 'AWAITING_EMAIL_VERIFICATION'
  AND OLD.draft_expires_at IS NOT NULL
  AND NEW.draft_expired_at >= OLD.draft_expires_at
BEGIN
  INSERT INTO audit_logs (
    audit_id,
    actor_user_id,
    action,
    entity_type,
    entity_id,
    before_json,
    after_json,
    reason,
    created_at
  )
  VALUES (
    lower(hex(randomblob(16))),
    NULL,
    'REGISTRATION_DRAFT_EXPIRED',
    'USER_REGISTRATION',
    NEW.user_id,
    json_object(
      'registration_status', OLD.registration_status,
      'draft_expires_at', OLD.draft_expires_at,
      'draft_expired_at', OLD.draft_expired_at
    ),
    json_object(
      'registration_status', NEW.registration_status,
      'draft_expires_at', NEW.draft_expires_at,
      'draft_expired_at', NEW.draft_expired_at
    ),
    'Automatic registration draft expiry after configured retention period.',
    NEW.draft_expired_at
  );
END;

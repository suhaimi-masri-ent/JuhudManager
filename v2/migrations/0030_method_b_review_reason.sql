-- JuhudManager V2
-- Migration 0030: Method B Review Decision Reason
--
-- Stores the reason for both approval and rejection.
-- Updates the existing review audit trigger to include that reason.
-- Existing registration records remain unchanged.

PRAGMA foreign_keys = ON;

ALTER TABLE user_registration_reviews
ADD COLUMN review_reason TEXT;

DROP TRIGGER IF EXISTS trg_registration_review_audit;

CREATE TRIGGER trg_registration_review_audit
AFTER UPDATE OF registration_status ON user_registration_reviews
WHEN OLD.registration_status = 'PENDING_REVIEW'
 AND NEW.registration_status IN ('APPROVED', 'REJECTED')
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
    NEW.reviewed_by,
    CASE
      WHEN NEW.registration_status = 'APPROVED'
        THEN 'REGISTRATION_APPROVED'
      ELSE 'REGISTRATION_REJECTED'
    END,
    'USER_REGISTRATION',
    NEW.user_id,
    json_object(
      'registration_status', OLD.registration_status,
      'account_status', 'DISABLED'
    ),
    json_object(
      'registration_status', NEW.registration_status,
      'account_status',
        CASE
          WHEN NEW.registration_status = 'APPROVED'
            THEN 'ACTIVE'
          ELSE 'DISABLED'
        END,
      'reviewed_by', NEW.reviewed_by,
      'reviewed_at', NEW.reviewed_at,
      'review_reason', NEW.review_reason
    ),
    NEW.review_reason,
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  );
END;

CREATE TRIGGER trg_method_b_review_reason_guard
BEFORE UPDATE OF registration_status ON user_registration_reviews
WHEN OLD.registration_method = 'METHOD_B'
 AND OLD.registration_status = 'PENDING_REVIEW'
 AND NEW.registration_status IN ('APPROVED', 'REJECTED')
 AND (
   NEW.review_reason IS NULL
   OR length(trim(NEW.review_reason)) = 0
 )
BEGIN
  SELECT RAISE(
    ABORT,
    'A review reason is required for Method B approval or rejection.'
  );
END;

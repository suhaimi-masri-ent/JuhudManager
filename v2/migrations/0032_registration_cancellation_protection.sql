
-- JuhudManager V2
-- Migration 0032: Protect Super Admin targets during registration cancellation.
--
-- Requires migrations 0001-0031.
-- Cancellation remains an auditable operation.
-- Bootstrap owner and all SUPER_ADMIN accounts are protected.
-- Active sessions must be revoked before cancellation can complete.

PRAGMA foreign_keys = ON;

CREATE TRIGGER trg_registration_cancellation_protected_target_guard
BEFORE UPDATE OF registration_status
ON user_registration_reviews
WHEN OLD.registration_status IN (
  'AWAITING_EMAIL_VERIFICATION',
  'AWAITING_ADMIN_VERIFICATION'
)
AND NEW.registration_status = 'CANCELLED'
BEGIN
  -- Never cancel the immutable bootstrap owner, even if the account
  -- has not completed bootstrap or does not currently hold a role.
  SELECT CASE
    WHEN EXISTS (
      SELECT 1
      FROM super_admin_bootstrap_state s
      WHERE s.user_id = NEW.user_id
    )
    THEN RAISE(
      ABORT,
      'The protected bootstrap owner cannot be cancelled.'
    )
  END;

  -- Never cancel an account assigned the SUPER_ADMIN role.
  SELECT CASE
    WHEN EXISTS (
      SELECT 1
      FROM user_roles ur
      INNER JOIN roles r
        ON r.role_id = ur.role_id
      WHERE ur.user_id = NEW.user_id
        AND r.role_code = 'SUPER_ADMIN'
    )
    THEN RAISE(
      ABORT,
      'A SUPER_ADMIN account cannot be cancelled.'
    )
  END;

  -- The application must record revocation events and revoke all
  -- active sessions before changing the registration status.
  SELECT CASE
    WHEN EXISTS (
      SELECT 1
      FROM user_sessions s
      WHERE s.user_id = NEW.user_id
        AND s.revoked_at IS NULL
    )
    THEN RAISE(
      ABORT,
      'All active sessions must be revoked before registration cancellation.'
    )
  END;
END;


-- JuhudManager V2
-- Migration 0028: Method B Admin National ID Verification
--
-- Enforces country-scoped Admin authority and synchronizes the
-- authentication identity with its durable registration identity claim.
--
-- No National ID plaintext is written to audit logs.

PRAGMA foreign_keys = ON;

CREATE TRIGGER trg_method_b_manual_identity_verification_guard
BEFORE UPDATE OF
  verification_status,
  verification_method,
  verified_by,
  verified_at,
  expires_at
ON user_auth_identities
WHEN
  NEW.identity_type = 'NATIONAL_ID'
  AND NEW.verification_status = 'VERIFIED'
  AND NEW.verification_method = 'ADMIN_MANUAL'
  AND OLD.verification_status IN ('PENDING', 'EXPIRED')
  AND OLD.verified_at IS NULL
BEGIN
  SELECT CASE
    WHEN
      NEW.verified_by IS NULL
      OR NEW.verified_at IS NULL
      OR NEW.expires_at IS NOT NULL
    THEN RAISE(
      ABORT,
      'Method B manual verification metadata is incomplete.'
    )
  END;

  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM user_registration_reviews r
      INNER JOIN users u
        ON u.user_id = r.user_id
      INNER JOIN countries c
        ON c.country_id = r.registration_country_id
      INNER JOIN user_registration_identity_details d
        ON d.user_id = r.user_id
       AND d.identity_type = 'NATIONAL_ID'
       AND d.identity_scope = NEW.identity_scope
       AND d.identity_hash = NEW.identity_hash
       AND d.identity_status = 'UNVERIFIED'
      WHERE r.user_id = NEW.user_id
        AND r.registration_method = 'METHOD_B'
        AND r.registration_status = 'AWAITING_ADMIN_VERIFICATION'
        AND r.draft_expired_at IS NULL
        AND r.draft_expires_at IS NOT NULL
        AND r.draft_expires_at > NEW.verified_at
        AND u.account_status = 'DISABLED'
        AND (u.email IS NULL OR length(trim(u.email)) = 0)
        AND c.country_status = 'ACTIVE'
    )
    THEN RAISE(
      ABORT,
      'Method B registration is not eligible for National ID verification.'
    )
  END;

  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM user_roles ur
      INNER JOIN roles ro
        ON ro.role_id = ur.role_id
      WHERE ur.user_id = NEW.verified_by
        AND ro.role_code IN ('ADMIN', 'SUPER_ADMIN')
    )
    THEN RAISE(
      ABORT,
      'National ID verifier must have an Admin role.'
    )
  END;

  SELECT CASE
    WHEN NOT (
      EXISTS (
        SELECT 1
        FROM user_roles ur
        INNER JOIN roles ro
          ON ro.role_id = ur.role_id
        WHERE ur.user_id = NEW.verified_by
          AND ro.role_code = 'SUPER_ADMIN'
      )
      OR EXISTS (
        SELECT 1
        FROM user_registration_reviews r
        INNER JOIN user_country_assignments a
          ON a.country_id = r.registration_country_id
        WHERE r.user_id = NEW.user_id
          AND r.registration_method = 'METHOD_B'
          AND a.user_id = NEW.verified_by
          AND a.assignment_role_code = 'ADMIN'
          AND a.assignment_status = 'ACTIVE'
      )
    )
    THEN RAISE(
      ABORT,
      'National ID verifier is not assigned to the registration country.'
    )
  END;
END;

CREATE TRIGGER trg_method_b_manual_identity_verification_sync
AFTER UPDATE OF
  verification_status,
  verification_method,
  verified_by,
  verified_at
ON user_auth_identities
WHEN
  NEW.identity_type = 'NATIONAL_ID'
  AND NEW.verification_status = 'VERIFIED'
  AND NEW.verification_method = 'ADMIN_MANUAL'
  AND NEW.verified_by IS NOT NULL
  AND NEW.verified_at IS NOT NULL
  AND OLD.verification_status IN ('PENDING', 'EXPIRED')
  AND OLD.verified_at IS NULL
BEGIN
  UPDATE user_registration_identity_details
  SET
    identity_status = 'VERIFIED',
    updated_at = NEW.verified_at
  WHERE user_id = NEW.user_id
    AND identity_type = 'NATIONAL_ID'
    AND identity_scope = NEW.identity_scope
    AND identity_hash = NEW.identity_hash
    AND identity_status = 'UNVERIFIED';
END;

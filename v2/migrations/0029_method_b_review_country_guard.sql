
-- JuhudManager V2
-- Migration 0029: Method B Country Admin Review Guard
--
-- Ensures that a Country Admin reviewing a Method B registration
-- has an active ADMIN assignment in the registration country.
--
-- SUPER_ADMIN remains globally authorized.
-- This migration does not modify existing registration records.

PRAGMA foreign_keys = ON;

CREATE TRIGGER trg_method_b_review_country_admin_guard
BEFORE UPDATE OF
  registration_status,
  reviewed_by,
  reviewed_at
ON user_registration_reviews
WHEN
  OLD.registration_method = 'METHOD_B'
  AND OLD.registration_status = 'PENDING_REVIEW'
  AND NEW.registration_status IN ('APPROVED', 'REJECTED')
  AND NOT EXISTS (
    SELECT 1
    FROM user_roles ur
    INNER JOIN roles ro
      ON ro.role_id = ur.role_id
    WHERE ur.user_id = NEW.reviewed_by
      AND ro.role_code = 'SUPER_ADMIN'
  )
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM user_roles ur
      INNER JOIN roles ro
        ON ro.role_id = ur.role_id
      WHERE ur.user_id = NEW.reviewed_by
        AND ro.role_code = 'ADMIN'
    )
    THEN RAISE(
      ABORT,
      'Method B reviewer must have an Admin role.'
    )
  END;

  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM user_country_assignments a
      WHERE a.user_id = NEW.reviewed_by
        AND a.country_id = NEW.registration_country_id
        AND a.assignment_role_code = 'ADMIN'
        AND a.assignment_status = 'ACTIVE'
    )
    THEN RAISE(
      ABORT,
      'Country Admin is not actively assigned to this registration country.'
    )
  END;
END;

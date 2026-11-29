
-- JuhudManager V2
-- Migration: 0025_registration_recovery_atomicity_guards.sql
-- Requires migration 0024.
--
-- Purpose:
-- Enforce atomic registration recovery OTP and grant consumption.
-- Prevent partial state changes when a recovery transaction fails.

PRAGMA foreign_keys = ON;

-- =========================================================
-- 1. RECOVERY OTP CONSUMPTION GUARD
-- =========================================================
--
-- A recovery OTP may only be consumed after a valid,
-- active recovery grant has been inserted for the same
-- registration claim in the same transaction.
--
-- RAISE(ABORT) rolls back the complete D1 batch.

CREATE TRIGGER trg_registration_recovery_otp_grant_guard
BEFORE UPDATE OF consumed_at
ON registration_recovery_otp_requests
WHEN OLD.consumed_at IS NULL
  AND NEW.consumed_at IS NOT NULL
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM registration_recovery_grants g
      WHERE g.claim_id = NEW.claim_id
        AND g.user_id = NEW.user_id
        AND g.consumed_at IS NULL
        AND g.invalidated_at IS NULL
        AND g.expires_at > NEW.consumed_at
    )
    THEN RAISE(
      ABORT,
      'A valid recovery grant is required before recovery OTP consumption.'
    )
  END;
END;


-- =========================================================
-- 2. RECOVERY GRANT CONSUMPTION GUARD
-- =========================================================
--
-- A recovery grant may only be consumed after the original
-- email identity has been successfully renewed and is
-- PENDING with a future reservation expiry.
--
-- If identity renewal fails, this trigger aborts the
-- complete D1 batch and rolls back the attempted renewal.

CREATE TRIGGER trg_registration_recovery_grant_identity_guard
BEFORE UPDATE OF consumed_at
ON registration_recovery_grants
WHEN OLD.consumed_at IS NULL
  AND NEW.consumed_at IS NOT NULL
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM registration_draft_email_claims c
      INNER JOIN user_auth_identities i
        ON i.identity_id = c.identity_id
       AND i.user_id = c.user_id
      INNER JOIN user_registration_reviews r
        ON r.user_id = c.user_id
      WHERE c.claim_id = NEW.claim_id
        AND c.user_id = NEW.user_id
        AND c.claim_status = 'ACTIVE'
        AND c.expires_at > NEW.consumed_at
        AND i.identity_type = 'EMAIL'
        AND i.identity_scope = 'GLOBAL'
        AND i.verification_status = 'PENDING'
        AND i.verified_at IS NULL
        AND i.expires_at IS NOT NULL
        AND i.expires_at > NEW.consumed_at
        AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
        AND r.draft_expired_at IS NULL
        AND r.draft_expires_at > NEW.consumed_at
    )
    THEN RAISE(
      ABORT,
      'The original email identity must be renewed before recovery grant consumption.'
    )
  END;
END;

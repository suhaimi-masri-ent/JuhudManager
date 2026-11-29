
-- JuhudManager V2
-- Migration: 0024_registration_draft_lifecycle_and_recovery.sql
-- Requires migrations 0001-0023.
--
-- Purpose:
-- 1. Add configurable registration draft retention.
-- 2. Reserve registration email claims for the draft lifecycle.
-- 3. Add registration-start idempotency records.
-- 4. Add secure registration recovery OTP and one-use grants.
-- 5. Enforce email-claim conversion before registration OTP consumption.
-- 6. Preserve all existing user and durable identity history.
--
-- IMPORTANT:
-- Apply only to the dedicated JuhudManager V2 D1 database.
-- Do not apply to V1.
-- No existing draft is backfilled or deleted by this migration.

PRAGMA foreign_keys = ON;

-- =========================================================
-- 1. REGISTRATION DRAFT LIFECYCLE FIELDS
-- =========================================================

ALTER TABLE user_registration_reviews
ADD COLUMN draft_expires_at TEXT;

ALTER TABLE user_registration_reviews
ADD COLUMN retention_started_at TEXT;

ALTER TABLE user_registration_reviews
ADD COLUMN draft_expired_at TEXT;

CREATE INDEX idx_registration_draft_expiry
ON user_registration_reviews(draft_expires_at)
WHERE draft_expires_at IS NOT NULL
  AND draft_expired_at IS NULL;


-- =========================================================
-- 2. REGISTRATION EMAIL CLAIMS
-- =========================================================
--
-- The email claim protects the original registration email
-- throughout the draft lifecycle, independently of the
-- temporary 15-minute authentication identity reservation.
--
-- No plaintext or encrypted email is stored here.
-- email_hash uses the EMAIL:GLOBAL HMAC format.

CREATE TABLE registration_draft_email_claims (
  claim_id TEXT PRIMARY KEY,

  user_id TEXT NOT NULL
    REFERENCES users(user_id),

  identity_id TEXT NOT NULL,

  email_hash TEXT NOT NULL
    CHECK (length(trim(email_hash)) > 0),

  hash_key_version INTEGER NOT NULL
    CHECK (hash_key_version > 0),

  claim_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (claim_status IN (
      'ACTIVE',
      'CONVERTED',
      'RELEASED',
      'EXPIRED'
    )),

  retention_started_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,

  released_at TEXT,
  release_reason TEXT,

  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),

  updated_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),

  CHECK (expires_at > retention_started_at),

  CHECK (
    (
      claim_status IN ('RELEASED', 'EXPIRED')
      AND released_at IS NOT NULL
    )
    OR
    (
      claim_status IN ('ACTIVE', 'CONVERTED')
      AND released_at IS NULL
    )
  ),

  CHECK (
    claim_status <> 'RELEASED'
    OR (
      release_reason IS NOT NULL
      AND length(trim(release_reason)) > 0
    )
  ),

  CHECK (
    claim_status <> 'EXPIRED'
    OR release_reason IS NULL
    OR length(trim(release_reason)) > 0
  ),

  UNIQUE (claim_id, user_id),
  UNIQUE (claim_id, user_id, identity_id),

  FOREIGN KEY (identity_id, user_id)
    REFERENCES user_auth_identities(identity_id, user_id)
);

CREATE UNIQUE INDEX uq_registration_email_claim_active
ON registration_draft_email_claims(email_hash)
WHERE claim_status = 'ACTIVE';

CREATE INDEX idx_registration_email_claim_user
ON registration_draft_email_claims(user_id, claim_status);

CREATE INDEX idx_registration_email_claim_expiry
ON registration_draft_email_claims(expires_at)
WHERE claim_status = 'ACTIVE';


-- =========================================================
-- 3. REGISTRATION START IDEMPOTENCY
-- =========================================================
--
-- Store only hashes of the client idempotency key and
-- request fingerprint. Never store the raw key.
--
-- Expired records have a separate 24-hour retention.

CREATE TABLE registration_start_idempotency (
  idempotency_id TEXT PRIMARY KEY,

  idempotency_key_hash TEXT NOT NULL UNIQUE
    CHECK (length(trim(idempotency_key_hash)) > 0),

  request_fingerprint_hash TEXT NOT NULL
    CHECK (length(trim(request_fingerprint_hash)) > 0),

  user_id TEXT NOT NULL
    REFERENCES users(user_id),

  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,

  CHECK (expires_at > created_at)
);

CREATE INDEX idx_registration_idempotency_user
ON registration_start_idempotency(user_id, created_at);

CREATE INDEX idx_registration_idempotency_expiry
ON registration_start_idempotency(expires_at);


-- =========================================================
-- 4. REGISTRATION RECOVERY OTP REQUESTS
-- =========================================================
--
-- OTP destination is never duplicated here.
-- The application retrieves and decrypts the original
-- email from user_auth_identities using identity_id.
--
-- Only the OTP hash is stored.

CREATE TABLE registration_recovery_otp_requests (
  recovery_otp_id TEXT PRIMARY KEY,

  claim_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  identity_id TEXT NOT NULL,

  otp_hash TEXT NOT NULL
    CHECK (length(trim(otp_hash)) > 0),

  otp_hash_key_version INTEGER NOT NULL
    CHECK (otp_hash_key_version > 0),

  expires_at TEXT NOT NULL,

  attempt_count INTEGER NOT NULL DEFAULT 0
    CHECK (attempt_count >= 0),

  max_attempts INTEGER NOT NULL DEFAULT 5
    CHECK (max_attempts > 0),

  last_sent_at TEXT NOT NULL,

  consumed_at TEXT,
  invalidated_at TEXT,

  created_at TEXT NOT NULL,

  CHECK (attempt_count <= max_attempts),
  CHECK (expires_at > last_sent_at),

  CHECK (
    consumed_at IS NULL
    OR invalidated_at IS NULL
  ),

  FOREIGN KEY (claim_id, user_id, identity_id)
    REFERENCES registration_draft_email_claims(
      claim_id,
      user_id,
      identity_id
    )
);

CREATE UNIQUE INDEX uq_registration_recovery_otp_active
ON registration_recovery_otp_requests(claim_id)
WHERE consumed_at IS NULL
  AND invalidated_at IS NULL;

CREATE INDEX idx_registration_recovery_otp_user
ON registration_recovery_otp_requests(user_id, created_at);

CREATE INDEX idx_registration_recovery_otp_expiry
ON registration_recovery_otp_requests(expires_at)
WHERE consumed_at IS NULL
  AND invalidated_at IS NULL;


-- =========================================================
-- 5. REGISTRATION RECOVERY GRANTS
-- =========================================================
--
-- Store only the one-use grant token hash.
-- Grant lifetime is 10 minutes.
--
-- The application consumes a grant atomically and rejects
-- expired, consumed or invalidated grants.

CREATE TABLE registration_recovery_grants (
  grant_id TEXT PRIMARY KEY,

  claim_id TEXT NOT NULL,
  user_id TEXT NOT NULL,

  token_hash TEXT NOT NULL UNIQUE
    CHECK (length(trim(token_hash)) > 0),

  hash_key_version INTEGER NOT NULL
    CHECK (hash_key_version > 0),

  expires_at TEXT NOT NULL,

  consumed_at TEXT,
  invalidated_at TEXT,

  created_at TEXT NOT NULL,

  CHECK (expires_at > created_at),

  CHECK (
    consumed_at IS NULL
    OR invalidated_at IS NULL
  ),

  FOREIGN KEY (claim_id, user_id)
    REFERENCES registration_draft_email_claims(
      claim_id,
      user_id
    )
);

CREATE UNIQUE INDEX uq_registration_recovery_grant_active
ON registration_recovery_grants(claim_id)
WHERE consumed_at IS NULL
  AND invalidated_at IS NULL;

CREATE INDEX idx_registration_recovery_grant_expiry
ON registration_recovery_grants(expires_at)
WHERE consumed_at IS NULL
  AND invalidated_at IS NULL;

CREATE INDEX idx_registration_recovery_grant_user
ON registration_recovery_grants(user_id, created_at);


-- =========================================================
-- 6. REGISTRATION LIFECYCLE SETTINGS
-- =========================================================
--
-- Default draft retention: 30 days.
-- Allowed range: 1-365 days.
--
-- New settings apply to new drafts only.
-- Existing draft expiry timestamps are not recalculated.

CREATE TABLE registration_lifecycle_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,

  updated_by TEXT
    REFERENCES users(user_id),

  updated_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),

  CHECK (
    setting_key <> 'draft_retention_days'
    OR (
      setting_value NOT GLOB '*[^0-9]*'
      AND length(setting_value) BETWEEN 1 AND 3
      AND CAST(setting_value AS INTEGER) BETWEEN 1 AND 365
    )
  )
);

INSERT INTO registration_lifecycle_settings (
  setting_key,
  setting_value
)
VALUES (
  'draft_retention_days',
  '30'
);


-- =========================================================
-- 7. EMAIL CLAIM CONVERSION GUARD
-- =========================================================
--
-- Legacy registrations without a registration email claim
-- remain compatible.
--
-- For registrations that have a claim, the claim must be
-- CONVERTED before the REGISTER OTP can be consumed.
--
-- RAISE(ABORT) is intentional: it rolls back the complete
-- D1 batch, including identity verification, user email
-- update and registration review transition.
--
-- A RELEASED or EXPIRED claim must never pass this guard.

CREATE TRIGGER trg_registration_otp_email_claim_guard
BEFORE UPDATE OF consumed_at ON auth_otp_requests
WHEN OLD.consumed_at IS NULL
  AND NEW.consumed_at IS NOT NULL
  AND NEW.otp_purpose = 'REGISTER'
BEGIN
  SELECT CASE
    WHEN EXISTS (
      SELECT 1
      FROM registration_draft_email_claims c
      WHERE c.user_id = NEW.user_id
        AND c.identity_id = NEW.identity_id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM registration_draft_email_claims c
      INNER JOIN user_auth_identities i
        ON i.identity_id = c.identity_id
       AND i.user_id = c.user_id
      WHERE c.user_id = NEW.user_id
        AND c.identity_id = NEW.identity_id
        AND c.email_hash = i.identity_hash
        AND c.claim_status = 'CONVERTED'
        AND c.released_at IS NULL
        AND i.identity_type = 'EMAIL'
        AND i.identity_scope = 'GLOBAL'
        AND i.verification_status = 'VERIFIED'
        AND i.verified_at IS NOT NULL
        AND i.expires_at IS NULL
    )
    THEN RAISE(
      ABORT,
      'Registration email claim must be converted before OTP consumption.'
    )
  END;
END;

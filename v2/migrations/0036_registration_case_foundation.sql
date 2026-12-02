
-- JuhudManager V2
-- Migration 0036: Registration Case Foundation
--
-- Purpose:
-- 1. Introduce registration_id as the identity of each registration case.
-- 2. Preserve one primary user_id per individual.
-- 3. Backfill every existing registration review into one case.
-- 4. Preserve a permanent mapping to the legacy review record.
-- 5. Keep the existing user_registration_reviews table untouched.
--
-- Requires migrations 0001 through 0035.
-- Apply only after application compatibility work is ready.
-- Do not apply to V1.
--
-- IMPORTANT:
-- This migration is additive. It does not change account status,
-- credentials, identity claims, sessions, roles or existing review rows.

PRAGMA foreign_keys = ON;

-- =========================================================
-- 1. REGISTRATION CASES
-- =========================================================

CREATE TABLE registration_cases (
  registration_id TEXT PRIMARY KEY,

  user_id TEXT NOT NULL
    REFERENCES users(user_id),

  registration_method TEXT NOT NULL
    CHECK (
      registration_method IN ('METHOD_A', 'METHOD_B', 'LEGACY')
    ),

  registration_country_id TEXT
    REFERENCES countries(country_id),

  registration_status TEXT NOT NULL
    CHECK (
      registration_status IN (
        'AWAITING_EMAIL_VERIFICATION',
        'AWAITING_ADMIN_VERIFICATION',
        'PENDING_REVIEW',
        'APPROVED',
        'REJECTED',
        'CANCELLED'
      )
    ),

  reviewed_by TEXT
    REFERENCES users(user_id),

  reviewed_at TEXT,

  rejection_reason TEXT,
  cancellation_reason TEXT,
  review_reason TEXT,

  admin_assisted_recovery_at TEXT,

  admin_assisted_recovery_by TEXT
    REFERENCES users(user_id),

  admin_assisted_recovery_method TEXT
    CHECK (
      admin_assisted_recovery_method IS NULL
      OR admin_assisted_recovery_method IN (
        'ORIGINAL_DOCUMENT_CHECK',
        'DIRECT_CONTACT',
        'OTHER'
      )
    ),

  admin_assisted_recovery_reason TEXT,

  draft_expires_at TEXT,
  retention_started_at TEXT,
  draft_expired_at TEXT,

  previous_registration_id TEXT,

  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,

  -- Preserve the legacy method/country relationship.
  CHECK (
    (
      registration_method = 'LEGACY'
      AND registration_country_id IS NULL
    )
    OR
    (
      registration_method IN ('METHOD_A', 'METHOD_B')
      AND registration_country_id IS NOT NULL
    )
  ),

  -- Preserve method-specific initial status rules.
  CHECK (
    registration_method = 'LEGACY'
    OR (
      registration_method = 'METHOD_A'
      AND registration_status <> 'AWAITING_ADMIN_VERIFICATION'
    )
    OR (
      registration_method = 'METHOD_B'
      AND registration_status <> 'AWAITING_EMAIL_VERIFICATION'
    )
  ),

  -- Preserve the existing review metadata requirements.
  CHECK (
    (
      registration_status IN (
        'AWAITING_EMAIL_VERIFICATION',
        'AWAITING_ADMIN_VERIFICATION',
        'PENDING_REVIEW'
      )
      AND reviewed_by IS NULL
      AND reviewed_at IS NULL
    )
    OR
    (
      registration_status IN (
        'APPROVED',
        'REJECTED',
        'CANCELLED'
      )
      AND reviewed_by IS NOT NULL
      AND reviewed_at IS NOT NULL
    )
  ),

  CHECK (
    (
      registration_status = 'REJECTED'
      AND rejection_reason IS NOT NULL
      AND length(trim(rejection_reason)) > 0
    )
    OR
    (
      registration_status <> 'REJECTED'
      AND rejection_reason IS NULL
    )
  ),

  CHECK (
    (
      registration_status = 'CANCELLED'
      AND cancellation_reason IS NOT NULL
      AND length(trim(cancellation_reason)) > 0
    )
    OR
    (
      registration_status <> 'CANCELLED'
      AND cancellation_reason IS NULL
    )
  ),

  -- Supports same-person re-registration links.
  UNIQUE (registration_id, user_id),

  FOREIGN KEY (previous_registration_id, user_id)
    REFERENCES registration_cases(registration_id, user_id)
);

-- =========================================================
-- 2. PERMANENT LEGACY MAPPING
-- =========================================================

CREATE TABLE registration_case_legacy_map (
  user_id TEXT PRIMARY KEY
    REFERENCES users(user_id),

  registration_id TEXT NOT NULL UNIQUE,

  mapped_at TEXT NOT NULL,

  -- The mapped case must belong to the same user.
  FOREIGN KEY (registration_id, user_id)
    REFERENCES registration_cases(registration_id, user_id)
);

-- =========================================================
-- 3. BACKFILL STAGING TABLE
-- =========================================================
-- Generate registration_id once per legacy user.
-- The same staged ID is used for both destination tables.
--
-- This table is dropped only after successful validation.

CREATE TABLE registration_case_backfill_stage (
  user_id TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL UNIQUE,

  registration_method TEXT NOT NULL,
  registration_country_id TEXT,
  registration_status TEXT NOT NULL,

  reviewed_by TEXT,
  reviewed_at TEXT,

  rejection_reason TEXT,
  cancellation_reason TEXT,
  review_reason TEXT,

  admin_assisted_recovery_at TEXT,
  admin_assisted_recovery_by TEXT,
  admin_assisted_recovery_method TEXT,
  admin_assisted_recovery_reason TEXT,

  draft_expires_at TEXT,
  retention_started_at TEXT,
  draft_expired_at TEXT,

  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO registration_case_backfill_stage (
  user_id,
  registration_id,
  registration_method,
  registration_country_id,
  registration_status,
  reviewed_by,
  reviewed_at,
  rejection_reason,
  cancellation_reason,
  review_reason,
  admin_assisted_recovery_at,
  admin_assisted_recovery_by,
  admin_assisted_recovery_method,
  admin_assisted_recovery_reason,
  draft_expires_at,
  retention_started_at,
  draft_expired_at,
  created_at,
  updated_at
)
SELECT
  r.user_id,
  lower(hex(randomblob(16))),
  r.registration_method,
  r.registration_country_id,
  r.registration_status,
  r.reviewed_by,
  r.reviewed_at,
  r.rejection_reason,
  r.cancellation_reason,
  r.review_reason,
  r.admin_assisted_recovery_at,
  r.admin_assisted_recovery_by,
  r.admin_assisted_recovery_method,
  r.admin_assisted_recovery_reason,
  r.draft_expires_at,
  r.retention_started_at,
  r.draft_expired_at,
  r.created_at,
  r.updated_at
FROM user_registration_reviews r;

-- =========================================================
-- 4. INSERT REGISTRATION CASES
-- =========================================================

INSERT INTO registration_cases (
  registration_id,
  user_id,
  registration_method,
  registration_country_id,
  registration_status,
  reviewed_by,
  reviewed_at,
  rejection_reason,
  cancellation_reason,
  review_reason,
  admin_assisted_recovery_at,
  admin_assisted_recovery_by,
  admin_assisted_recovery_method,
  admin_assisted_recovery_reason,
  draft_expires_at,
  retention_started_at,
  draft_expired_at,
  created_at,
  updated_at
)
SELECT
  registration_id,
  user_id,
  registration_method,
  registration_country_id,
  registration_status,
  reviewed_by,
  reviewed_at,
  rejection_reason,
  cancellation_reason,
  review_reason,
  admin_assisted_recovery_at,
  admin_assisted_recovery_by,
  admin_assisted_recovery_method,
  admin_assisted_recovery_reason,
  draft_expires_at,
  retention_started_at,
  draft_expired_at,
  created_at,
  updated_at
FROM registration_case_backfill_stage;

-- =========================================================
-- 5. INSERT LEGACY MAP
-- =========================================================

INSERT INTO registration_case_legacy_map (
  user_id,
  registration_id,
  mapped_at
)
SELECT
  user_id,
  registration_id,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM registration_case_backfill_stage;

-- =========================================================
-- 6. BACKFILL ASSERTIONS
-- =========================================================
-- Any failed assertion aborts the migration through CHECK(ok = 1).

CREATE TABLE registration_case_backfill_assert (
  ok INTEGER NOT NULL CHECK (ok = 1)
);

INSERT INTO registration_case_backfill_assert (ok)
SELECT CASE
  WHEN
    (SELECT COUNT(*) FROM registration_case_backfill_stage)
      = (SELECT COUNT(*) FROM registration_cases)

    AND
    (SELECT COUNT(*) FROM registration_case_backfill_stage)
      = (SELECT COUNT(*) FROM registration_case_legacy_map)

    AND NOT EXISTS (
      SELECT 1
      FROM registration_case_backfill_stage s
      LEFT JOIN registration_cases c
        ON c.registration_id = s.registration_id
       AND c.user_id = s.user_id
      WHERE c.registration_id IS NULL
    )

    AND NOT EXISTS (
      SELECT 1
      FROM registration_case_backfill_stage s
      LEFT JOIN registration_case_legacy_map m
        ON m.user_id = s.user_id
       AND m.registration_id = s.registration_id
      WHERE m.user_id IS NULL
    )

    AND NOT EXISTS (
      SELECT 1
      FROM registration_case_backfill_stage s
      JOIN registration_cases c
        ON c.registration_id = s.registration_id
       AND c.user_id = s.user_id
      WHERE
        c.registration_method IS NOT s.registration_method
        OR c.registration_country_id IS NOT s.registration_country_id
        OR c.registration_status IS NOT s.registration_status
        OR c.reviewed_by IS NOT s.reviewed_by
        OR c.reviewed_at IS NOT s.reviewed_at
        OR c.rejection_reason IS NOT s.rejection_reason
        OR c.cancellation_reason IS NOT s.cancellation_reason
        OR c.review_reason IS NOT s.review_reason
        OR c.created_at IS NOT s.created_at
        OR c.updated_at IS NOT s.updated_at
    )

  THEN 1
  ELSE 0
END;

-- =========================================================
-- 7. INDEXES
-- =========================================================

CREATE INDEX idx_registration_cases_user_created
ON registration_cases(user_id, created_at DESC);

CREATE INDEX idx_registration_cases_status_created
ON registration_cases(registration_status, created_at);

CREATE INDEX idx_registration_cases_country_status
ON registration_cases(registration_country_id, registration_status);

CREATE INDEX idx_registration_cases_method_status
ON registration_cases(registration_method, registration_status);

CREATE INDEX idx_registration_cases_previous
ON registration_cases(previous_registration_id)
WHERE previous_registration_id IS NOT NULL;

-- =========================================================
-- 8. LEGACY MAP IMMUTABILITY
-- =========================================================

CREATE TRIGGER trg_registration_case_legacy_map_no_update
BEFORE UPDATE ON registration_case_legacy_map
BEGIN
  SELECT RAISE(
    ABORT,
    'Legacy registration case mapping is immutable.'
  );
END;

CREATE TRIGGER trg_registration_case_legacy_map_no_delete
BEFORE DELETE ON registration_case_legacy_map
BEGIN
  SELECT RAISE(
    ABORT,
    'Legacy registration case mapping cannot be deleted.'
  );
END;

-- =========================================================
-- 9. CLEANUP
-- =========================================================

DROP TABLE registration_case_backfill_assert;
DROP TABLE registration_case_backfill_stage;

-- End of Migration 0036.

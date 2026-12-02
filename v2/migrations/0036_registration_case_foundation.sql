
-- JuhudManager V2
-- Migration 0036: Registration Case Foundation
--
-- Additive foundation only.
-- Existing user_registration_reviews remains untouched.
-- No account, role, credential, identity or session changes.
--
-- Requires migrations 0001 through 0035.

PRAGMA foreign_keys = ON;

-- 1. Registration cases

CREATE TABLE registration_cases (
  registration_id TEXT PRIMARY KEY
    CHECK (
      length(registration_id) = 32
      AND registration_id NOT GLOB '*[^0-9a-f]*'
    ),

  user_id TEXT NOT NULL
    REFERENCES users(user_id),

  registration_method TEXT NOT NULL
    CHECK (registration_method IN ('METHOD_A', 'METHOD_B', 'LEGACY')),

  registration_country_id TEXT
    REFERENCES countries(country_id),

  registration_status TEXT NOT NULL
    CHECK (registration_status IN (
      'AWAITING_EMAIL_VERIFICATION',
      'AWAITING_ADMIN_VERIFICATION',
      'PENDING_REVIEW',
      'APPROVED',
      'REJECTED',
      'CANCELLED'
    )),

  reviewed_by TEXT REFERENCES users(user_id),
  reviewed_at TEXT,

  rejection_reason TEXT,
  cancellation_reason TEXT,
  review_reason TEXT,

  admin_assisted_recovery_at TEXT,
  admin_assisted_recovery_by TEXT REFERENCES users(user_id),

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

  CHECK (
    (registration_method = 'LEGACY'
      AND registration_country_id IS NULL)
    OR
    (registration_method IN ('METHOD_A', 'METHOD_B')
      AND registration_country_id IS NOT NULL)
  ),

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
      registration_status IN ('APPROVED', 'REJECTED', 'CANCELLED')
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

  UNIQUE (registration_id, user_id),

  FOREIGN KEY (previous_registration_id, user_id)
    REFERENCES registration_cases(registration_id, user_id)
);

-- 2. Permanent legacy mapping

CREATE TABLE registration_case_legacy_map (
  user_id TEXT PRIMARY KEY
    REFERENCES users(user_id),

  registration_id TEXT NOT NULL UNIQUE,

  mapped_at TEXT NOT NULL,

  FOREIGN KEY (registration_id, user_id)
    REFERENCES registration_cases(registration_id, user_id)
);

-- 3. Generate exactly one stable ID per existing review row.

CREATE TABLE registration_case_backfill_stage_0036 (
  user_id TEXT PRIMARY KEY,
  registration_id TEXT NOT NULL UNIQUE
);

INSERT INTO registration_case_backfill_stage_0036 (
  user_id,
  registration_id
)
SELECT
  user_id,
  lower(hex(randomblob(16)))
FROM user_registration_reviews;

-- 4. Backfill cases, preserving original values.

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
  s.registration_id,
  r.user_id,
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
FROM user_registration_reviews r
JOIN registration_case_backfill_stage_0036 s
  ON s.user_id = r.user_id;

-- 5. Persist the legacy-to-case mapping.

INSERT INTO registration_case_legacy_map (
  user_id,
  registration_id,
  mapped_at
)
SELECT
  user_id,
  registration_id,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM registration_case_backfill_stage_0036;

-- 6. Assert complete and exact backfill.
-- A failed CHECK aborts the migration transaction.

CREATE TABLE registration_case_backfill_assert_0036 (
  ok INTEGER NOT NULL CHECK (ok = 1)
);

INSERT INTO registration_case_backfill_assert_0036 (ok)
SELECT CASE
  WHEN
    (SELECT COUNT(*) FROM user_registration_reviews)
      = (SELECT COUNT(*) FROM registration_cases)

    AND
    (SELECT COUNT(*) FROM user_registration_reviews)
      = (SELECT COUNT(*) FROM registration_case_legacy_map)

    AND NOT EXISTS (
      SELECT 1
      FROM user_registration_reviews r
      LEFT JOIN registration_cases c
        ON c.user_id = r.user_id
      LEFT JOIN registration_case_legacy_map m
        ON m.user_id = r.user_id
       AND m.registration_id = c.registration_id
      WHERE
        c.registration_id IS NULL
        OR m.user_id IS NULL
    )

    AND NOT EXISTS (
      SELECT 1
      FROM user_registration_reviews r
      JOIN registration_cases c
        ON c.user_id = r.user_id
      WHERE
        c.registration_method IS NOT r.registration_method
        OR c.registration_country_id IS NOT r.registration_country_id
        OR c.registration_status IS NOT r.registration_status
        OR c.reviewed_by IS NOT r.reviewed_by
        OR c.reviewed_at IS NOT r.reviewed_at
        OR c.rejection_reason IS NOT r.rejection_reason
        OR c.cancellation_reason IS NOT r.cancellation_reason
        OR c.review_reason IS NOT r.review_reason
        OR c.admin_assisted_recovery_at IS NOT r.admin_assisted_recovery_at
        OR c.admin_assisted_recovery_by IS NOT r.admin_assisted_recovery_by
        OR c.admin_assisted_recovery_method IS NOT r.admin_assisted_recovery_method
        OR c.admin_assisted_recovery_reason IS NOT r.admin_assisted_recovery_reason
        OR c.draft_expires_at IS NOT r.draft_expires_at
        OR c.retention_started_at IS NOT r.retention_started_at
        OR c.draft_expired_at IS NOT r.draft_expired_at
        OR c.created_at IS NOT r.created_at
        OR c.updated_at IS NOT r.updated_at
    )

    AND NOT EXISTS (
      SELECT 1
      FROM registration_case_backfill_stage_0036 s
      LEFT JOIN registration_cases c
        ON c.registration_id = s.registration_id
       AND c.user_id = s.user_id
      WHERE c.registration_id IS NULL
    )

  THEN 1
  ELSE 0
END;

-- 7. Indexes for case retrieval.

CREATE INDEX idx_registration_cases_user_created
ON registration_cases(user_id, created_at DESC);

CREATE INDEX idx_registration_cases_status_created
ON registration_cases(registration_status, created_at);

CREATE INDEX idx_registration_cases_country_status
ON registration_cases(registration_country_id, registration_status);

CREATE INDEX idx_registration_cases_method_status
ON registration_cases(registration_method, registration_status);

CREATE INDEX idx_registration_cases_reviewer
ON registration_cases(reviewed_by, reviewed_at)
WHERE reviewed_by IS NOT NULL;

CREATE INDEX idx_registration_cases_draft_expiry
ON registration_cases(draft_expires_at)
WHERE draft_expires_at IS NOT NULL
  AND draft_expired_at IS NULL;

CREATE INDEX idx_registration_cases_previous
ON registration_cases(previous_registration_id)
WHERE previous_registration_id IS NOT NULL;

-- 8. Legacy mapping is immutable.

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

-- 9. Remove temporary migration objects.

DROP TABLE registration_case_backfill_assert_0036;
DROP TABLE registration_case_backfill_stage_0036;

-- End Migration 0036.

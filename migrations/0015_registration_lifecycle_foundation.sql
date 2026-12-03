-- JuhudManager New Core
-- Migration 0015: Registration lifecycle foundation
--
-- Keeps registration_cases.registration_status compatible with
-- Migration 0003. Additional workflow detail is stored separately.

CREATE TABLE IF NOT EXISTS registration_case_profiles (
  case_id TEXT PRIMARY KEY NOT NULL,

  registration_method TEXT NOT NULL
    CHECK (registration_method IN ('METHOD_A', 'METHOD_B')),

  issuing_country_code TEXT,

  workflow_stage TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (workflow_stage IN (
      'DRAFT',
      'AWAITING_EMAIL_VERIFICATION',
      'AWAITING_ADMIN_VERIFICATION',
      'PENDING_REVIEW',
      'APPROVED',
      'REJECTED',
      'CANCELLED',
      'EXPIRED',
      'COMPLETED'
    )),

  expires_at TEXT,
  closed_reason TEXT,

  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  updated_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CHECK (
    (registration_method = 'METHOD_A'
      AND issuing_country_code IS NULL)
    OR
    (registration_method = 'METHOD_B'
      AND issuing_country_code IS NOT NULL
      AND length(issuing_country_code) = 2)
  ),

  CHECK (
    closed_reason IS NULL
    OR length(trim(closed_reason)) > 0
  ),

  CHECK (
    workflow_stage <> 'EXPIRED'
    OR closed_reason = 'EXPIRED'
  )
);

CREATE INDEX IF NOT EXISTS idx_registration_case_profiles_method_stage
  ON registration_case_profiles(
    registration_method,
    workflow_stage
  );

CREATE INDEX IF NOT EXISTS idx_registration_case_profiles_expiry
  ON registration_case_profiles(expires_at)
  WHERE expires_at IS NOT NULL;

-- Prevent new active cases for an Individual who already has
-- another active Registration Case.
--
-- Existing historical records are not rewritten by this migration.

CREATE TRIGGER IF NOT EXISTS trg_registration_cases_one_active_insert
BEFORE INSERT ON registration_cases
FOR EACH ROW
WHEN NEW.registration_status IN (
  'DRAFT',
  'SUBMITTED',
  'EMAIL_VERIFICATION_PENDING',
  'UNDER_REVIEW',
  'PENDING_INFORMATION',
  'APPROVED'
)
AND EXISTS (
  SELECT 1
  FROM registration_cases existing
  WHERE existing.individual_id = NEW.individual_id
    AND existing.registration_status IN (
      'DRAFT',
      'SUBMITTED',
      'EMAIL_VERIFICATION_PENDING',
      'UNDER_REVIEW',
      'PENDING_INFORMATION',
      'APPROVED'
    )
)
BEGIN
  SELECT RAISE(
    ABORT,
    'Individual already has an active Registration Case'
  );
END;

CREATE TRIGGER IF NOT EXISTS trg_registration_cases_one_active_update
BEFORE UPDATE OF individual_id, registration_status
ON registration_cases
FOR EACH ROW
WHEN NEW.registration_status IN (
  'DRAFT',
  'SUBMITTED',
  'EMAIL_VERIFICATION_PENDING',
  'UNDER_REVIEW',
  'PENDING_INFORMATION',
  'APPROVED'
)
AND EXISTS (
  SELECT 1
  FROM registration_cases existing
  WHERE existing.individual_id = NEW.individual_id
    AND existing.case_id <> OLD.case_id
    AND existing.registration_status IN (
      'DRAFT',
      'SUBMITTED',
      'EMAIL_VERIFICATION_PENDING',
      'UNDER_REVIEW',
      'PENDING_INFORMATION',
      'APPROVED'
    )
)
BEGIN
  SELECT RAISE(
    ABORT,
    'Individual already has an active Registration Case'
  );
END;

-- Registration profile history is retained.
-- Only workflow fields may be updated by the trusted service.

CREATE TRIGGER IF NOT EXISTS trg_registration_case_profiles_id_immutable
BEFORE UPDATE OF case_id ON registration_case_profiles
WHEN NEW.case_id <> OLD.case_id
BEGIN
  SELECT RAISE(ABORT, 'Registration profile case_id is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_registration_case_profiles_method_immutable
BEFORE UPDATE OF registration_method, issuing_country_code
ON registration_case_profiles
WHEN NEW.registration_method <> OLD.registration_method
  OR NEW.issuing_country_code IS NOT OLD.issuing_country_code
BEGIN
  SELECT RAISE(
    ABORT,
    'Registration method and issuing country are immutable'
  );
END;

CREATE TRIGGER IF NOT EXISTS trg_registration_case_profiles_no_delete
BEFORE DELETE ON registration_case_profiles
BEGIN
  SELECT RAISE(
    ABORT,
    'Registration Case profiles cannot be deleted'
  );
END;

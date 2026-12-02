-- JuhudManager V2
-- Migration 0033: Registration Activation and Session Lifecycle Corrections
--
-- IMPORTANT:
-- 1. Apply only after the matching application code and tests are merged.
-- 2. Do not apply to V1.
-- 3. Existing rows are preserved. Existing sessions receive a hard expiry
--    capped at 12 hours from their original creation time.
--
PRAGMA foreign_keys = ON;

-- =========================================================
-- 1. SESSION HARD EXPIRY
-- =========================================================

ALTER TABLE user_sessions
ADD COLUMN max_expires_at TEXT;

UPDATE user_sessions
SET max_expires_at = strftime(
  '%Y-%m-%dT%H:%M:%fZ',
  created_at,
  '+12 hours'
)
WHERE max_expires_at IS NULL;

CREATE INDEX idx_user_sessions_max_expiry
ON user_sessions(max_expires_at)
WHERE revoked_at IS NULL;

-- =========================================================
-- 2. METHOD B ACTIVATION CODES
-- =========================================================
-- Only a hash is stored. The raw code must be displayed/delivered once
-- through an approved Admin-controlled channel and never logged.
-- Application code must use a high-entropy code (minimum 12 random digits),
-- HMAC_SECRET domain separation, constant-time comparison where applicable,
-- rate limits, and atomic consumption.

CREATE TABLE method_b_activation_codes (
  activation_code_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id),
  code_hash TEXT NOT NULL UNIQUE
    CHECK (length(trim(code_hash)) > 0),
  hash_key_version INTEGER NOT NULL DEFAULT 1
    CHECK (hash_key_version > 0),
  issued_by TEXT NOT NULL REFERENCES users(user_id),
  issue_reason TEXT NOT NULL
    CHECK (length(trim(issue_reason)) > 0),
  expires_at TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0
    CHECK (attempt_count >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5
    CHECK (max_attempts > 0),
  consumed_at TEXT,
  invalidated_at TEXT,
  created_at TEXT NOT NULL,
  CHECK (attempt_count <= max_attempts),
  CHECK (consumed_at IS NULL OR invalidated_at IS NULL)
);

CREATE INDEX idx_method_b_activation_user
ON method_b_activation_codes(user_id, created_at);

CREATE INDEX idx_method_b_activation_expiry
ON method_b_activation_codes(expires_at)
WHERE consumed_at IS NULL AND invalidated_at IS NULL;

CREATE UNIQUE INDEX uq_method_b_activation_active
ON method_b_activation_codes(user_id)
WHERE consumed_at IS NULL AND invalidated_at IS NULL;

-- Only an eligible Method B registration can receive a code.
-- Issuer must be a global SUPER_ADMIN or an ADMIN assigned to the
-- registration country. The application must additionally enforce route
-- authorization and rate limiting before attempting this insert.
CREATE TRIGGER trg_method_b_activation_issue_guard
BEFORE INSERT ON method_b_activation_codes
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM user_registration_reviews r
      INNER JOIN users u ON u.user_id = r.user_id
      INNER JOIN user_auth_identities i
        ON i.user_id = r.user_id
       AND i.identity_type = 'NATIONAL_ID'
       AND i.verification_status = 'VERIFIED'
       AND i.verification_method = 'ADMIN_MANUAL'
       AND i.verified_by IS NOT NULL
       AND i.verified_at IS NOT NULL
       AND i.expires_at IS NULL
      WHERE r.user_id = NEW.user_id
        AND r.registration_method = 'METHOD_B'
        AND r.registration_status = 'APPROVED'
        AND r.reviewed_by IS NOT NULL
        AND r.reviewed_at IS NOT NULL
        AND u.account_status = 'DISABLED'
        AND (u.email IS NULL OR length(trim(u.email)) = 0)
        AND NOT EXISTS (
          SELECT 1
          FROM user_credentials c
          WHERE c.user_id = u.user_id
            AND c.credential_type = 'PASSWORD'
            AND c.revoked_at IS NULL
        )
    )
    THEN RAISE(ABORT, 'Method B registration is not eligible for activation code issuance.')
  END;

  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM user_roles ur
      INNER JOIN roles ro ON ro.role_id = ur.role_id
      WHERE ur.user_id = NEW.issued_by
        AND ro.role_code = 'SUPER_ADMIN'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM user_roles ur
      INNER JOIN roles ro ON ro.role_id = ur.role_id
      INNER JOIN user_country_assignments a
        ON a.user_id = ur.user_id
       AND a.assignment_role_code = 'ADMIN'
       AND a.assignment_status = 'ACTIVE'
      INNER JOIN user_registration_reviews r
        ON r.registration_country_id = a.country_id
      WHERE ur.user_id = NEW.issued_by
        AND ro.role_code = 'ADMIN'
        AND r.user_id = NEW.user_id
        AND r.registration_method = 'METHOD_B'
        AND r.registration_status = 'APPROVED'
    )
    THEN RAISE(ABORT, 'Issuer is not authorized for this Method B registration.')
  END;
END;

-- A code can only be consumed once, before expiry, within its attempt
-- allowance, while the approved Method B account remains disabled.
CREATE TRIGGER trg_method_b_activation_consume_guard
BEFORE UPDATE OF consumed_at ON method_b_activation_codes
WHEN OLD.consumed_at IS NULL
 AND NEW.consumed_at IS NOT NULL
BEGIN
  SELECT CASE
    WHEN NEW.invalidated_at IS NOT NULL
      OR NEW.expires_at <= NEW.consumed_at
      OR NEW.attempt_count >= NEW.max_attempts
      OR NOT EXISTS (
        SELECT 1
        FROM user_registration_reviews r
        INNER JOIN users u ON u.user_id = r.user_id
        INNER JOIN user_auth_identities i
          ON i.user_id = r.user_id
         AND i.identity_type = 'NATIONAL_ID'
         AND i.verification_status = 'VERIFIED'
         AND i.verification_method = 'ADMIN_MANUAL'
         AND i.verified_by IS NOT NULL
         AND i.verified_at IS NOT NULL
         AND i.expires_at IS NULL
        WHERE r.user_id = NEW.user_id
          AND r.registration_method = 'METHOD_B'
          AND r.registration_status = 'APPROVED'
          AND r.reviewed_by IS NOT NULL
          AND r.reviewed_at IS NOT NULL
          AND u.account_status = 'DISABLED'
          AND (u.email IS NULL OR length(trim(u.email)) = 0)
          AND NOT EXISTS (
            SELECT 1
            FROM user_credentials c
            WHERE c.user_id = u.user_id
              AND c.credential_type = 'PASSWORD'
              AND c.revoked_at IS NULL
          )
      )
    THEN RAISE(ABORT, 'Method B activation code is not eligible for consumption.')
  END;
END;

CREATE TRIGGER trg_method_b_activation_immutable
BEFORE UPDATE ON method_b_activation_codes
WHEN NEW.activation_code_id IS NOT OLD.activation_code_id
  OR NEW.user_id IS NOT OLD.user_id
  OR NEW.code_hash IS NOT OLD.code_hash
  OR NEW.hash_key_version IS NOT OLD.hash_key_version
  OR NEW.issued_by IS NOT OLD.issued_by
  OR NEW.issue_reason IS NOT OLD.issue_reason
  OR NEW.expires_at IS NOT OLD.expires_at
  OR NEW.max_attempts IS NOT OLD.max_attempts
  OR NEW.created_at IS NOT OLD.created_at
  OR (OLD.consumed_at IS NOT NULL AND NEW.consumed_at IS NOT OLD.consumed_at)
  OR (OLD.invalidated_at IS NOT NULL AND NEW.invalidated_at IS NOT OLD.invalidated_at)
BEGIN
  SELECT RAISE(ABORT, 'Method B activation code security fields are immutable.');
END;

CREATE TRIGGER trg_method_b_activation_no_reactivation
BEFORE UPDATE OF consumed_at, invalidated_at ON method_b_activation_codes
WHEN (OLD.consumed_at IS NOT NULL AND NEW.consumed_at IS NULL)
  OR (OLD.invalidated_at IS NOT NULL AND NEW.invalidated_at IS NULL)
BEGIN
  SELECT RAISE(ABORT, 'Consumed or invalidated Method B activation codes cannot be reactivated.');
END;

-- =========================================================
-- 3. APPROVAL MUST NOT ACTIVATE THE ACCOUNT
-- =========================================================

DROP TRIGGER IF EXISTS trg_registration_review_apply_account_status;

CREATE TRIGGER trg_registration_review_apply_account_status
AFTER UPDATE OF registration_status ON user_registration_reviews
WHEN OLD.registration_status = 'PENDING_REVIEW'
 AND NEW.registration_status IN ('APPROVED', 'REJECTED')
BEGIN
  UPDATE users
  SET account_status = CASE
        WHEN NEW.registration_status = 'APPROVED'
         AND NEW.registration_method <> 'METHOD_B'
          THEN 'ACTIVE'
        ELSE 'DISABLED'
      END,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE user_id = NEW.user_id;
END;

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
           AND NEW.registration_method <> 'METHOD_B'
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

-- =========================================================
-- 4. METHOD B INITIAL STATE: NO PASSWORD AT REGISTRATION
-- =========================================================

DROP TRIGGER IF EXISTS trg_registration_method_initial_status_guard;

CREATE TRIGGER trg_registration_method_initial_status_guard
BEFORE INSERT ON user_registration_reviews
WHEN
  (NEW.registration_method = 'METHOD_A' AND (
    NEW.registration_status <> 'AWAITING_EMAIL_VERIFICATION'
    OR NOT EXISTS (
      SELECT 1 FROM users u
      WHERE u.user_id = NEW.user_id
        AND u.account_status = 'DISABLED'
        AND u.email IS NULL
    )
  ))
  OR
  (NEW.registration_method = 'METHOD_B' AND (
    NEW.registration_status <> 'AWAITING_ADMIN_VERIFICATION'
    OR NOT EXISTS (
      SELECT 1 FROM countries c
      WHERE c.country_id = NEW.registration_country_id
        AND c.country_status = 'ACTIVE'
    )
    OR NOT EXISTS (
      SELECT 1 FROM users u
      WHERE u.user_id = NEW.user_id
        AND u.account_status = 'DISABLED'
        AND u.email IS NULL
    )
    OR NOT EXISTS (
      SELECT 1 FROM user_auth_identities i
      WHERE i.user_id = NEW.user_id
        AND i.identity_type = 'NATIONAL_ID'
        AND i.verification_status = 'PENDING'
        AND i.expires_at IS NOT NULL
    )
    OR NOT EXISTS (
      SELECT 1 FROM user_registration_identity_details d
      WHERE d.user_id = NEW.user_id
        AND d.identity_type = 'NATIONAL_ID'
        AND d.identity_status = 'UNVERIFIED'
    )
    OR (SELECT COUNT(*) FROM user_auth_identities i
        WHERE i.user_id = NEW.user_id
          AND i.identity_type = 'NATIONAL_ID') <> 1
    OR (SELECT COUNT(*) FROM user_registration_identity_details d
        WHERE d.user_id = NEW.user_id
          AND d.identity_type = 'NATIONAL_ID') <> 1
    OR EXISTS (
      SELECT 1 FROM user_auth_identities i
      WHERE i.user_id = NEW.user_id
        AND i.identity_type IN ('EMAIL', 'WHATSAPP')
    )
    OR EXISTS (
      SELECT 1 FROM user_registration_identity_details d
      WHERE d.user_id = NEW.user_id
        AND d.identity_type <> 'NATIONAL_ID'
    )
    OR EXISTS (
      SELECT 1 FROM user_credentials c
      WHERE c.user_id = NEW.user_id
        AND c.credential_type = 'PASSWORD'
        AND c.revoked_at IS NULL
    )
  ))
BEGIN
  SELECT RAISE(
    ABORT,
    'New registration draft does not satisfy its method-specific initial state.'
  );
END;

-- =========================================================
-- 5. LEGACY METHOD B ACCOUNT NORMALIZATION
-- =========================================================
-- Under the approved lifecycle, approval does not itself activate a
-- Method B account. Normalize previously approved Method B accounts
-- that were activated by the old trigger. Keep registration approval
-- and review history intact.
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
SELECT
  lower(hex(randomblob(16))),
  NULL,
  'METHOD_B_ACCOUNT_RETURNED_TO_DISABLED',
  'USER',
  u.user_id,
  json_object('account_status', u.account_status),
  json_object('account_status', 'DISABLED'),
  'Migration 0033: Method B activation must occur only after dedicated activation code setup.',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM users u
INNER JOIN user_registration_reviews r ON r.user_id = u.user_id
WHERE r.registration_method = 'METHOD_B'
  AND r.registration_status = 'APPROVED'
  AND u.account_status <> 'DISABLED';

UPDATE users
SET account_status = 'DISABLED',
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE user_id IN (
  SELECT r.user_id
  FROM user_registration_reviews r
  WHERE r.registration_method = 'METHOD_B'
    AND r.registration_status = 'APPROVED'
)
AND account_status <> 'DISABLED';

-- Retain credential rows for audit, but revoke active passwords for
-- every Method B account. A fresh password is set only after the
-- dedicated post-approval activation code is consumed.
UPDATE user_credentials
SET revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE credential_type = 'PASSWORD'
  AND revoked_at IS NULL
  AND user_id IN (
    SELECT r.user_id
    FROM user_registration_reviews r
    WHERE r.registration_method = 'METHOD_B'
  );

-- Record the schema version in the migration ledger through the
-- existing Wrangler migration mechanism; do not add custom ledger SQL.

-- JuhudManager V2
-- Migration 0027: Method A / Method B registration review lifecycle
-- Rebuilds review table; preserves all existing rows as LEGACY.
PRAGMA foreign_keys = ON;

-- These two cross-table guards reference user_registration_reviews.
-- Drop and recreate them around the table swap so SQLite never leaves
-- a trigger bound to the temporary table name.
DROP TRIGGER IF EXISTS trg_registration_otp_completion_guard;
DROP TRIGGER IF EXISTS trg_registration_recovery_grant_identity_guard;

CREATE TABLE user_registration_reviews_new (
  user_id TEXT PRIMARY KEY REFERENCES users(user_id),
  registration_method TEXT NOT NULL DEFAULT 'LEGACY'
    CHECK (registration_method IN ('METHOD_A','METHOD_B','LEGACY')),
  registration_country_id TEXT REFERENCES countries(country_id),
  registration_status TEXT NOT NULL DEFAULT 'AWAITING_EMAIL_VERIFICATION'
    CHECK (registration_status IN (
      'AWAITING_EMAIL_VERIFICATION',
      'AWAITING_ADMIN_VERIFICATION',
      'PENDING_REVIEW','APPROVED','REJECTED','CANCELLED'
    )),
  reviewed_by TEXT REFERENCES users(user_id),
  reviewed_at TEXT,
  rejection_reason TEXT,
  cancellation_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  admin_assisted_recovery_at TEXT,
  admin_assisted_recovery_by TEXT REFERENCES users(user_id),
  admin_assisted_recovery_method TEXT
    CHECK (admin_assisted_recovery_method IS NULL OR admin_assisted_recovery_method IN (
      'ORIGINAL_DOCUMENT_CHECK','DIRECT_CONTACT','OTHER'
    )),
  admin_assisted_recovery_reason TEXT,
  draft_expires_at TEXT,
  retention_started_at TEXT,
  draft_expired_at TEXT,
  CHECK (
    (registration_method = 'LEGACY' AND registration_country_id IS NULL)
    OR
    (registration_method IN ('METHOD_A','METHOD_B') AND registration_country_id IS NOT NULL)
  ),
  CHECK (
    registration_method = 'LEGACY'
    OR (registration_method = 'METHOD_A' AND registration_status <> 'AWAITING_ADMIN_VERIFICATION')
    OR (registration_method = 'METHOD_B' AND registration_status <> 'AWAITING_EMAIL_VERIFICATION')
  ),
  CHECK (
    (registration_status IN ('AWAITING_EMAIL_VERIFICATION','AWAITING_ADMIN_VERIFICATION','PENDING_REVIEW')
      AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR
    (registration_status IN ('APPROVED','REJECTED','CANCELLED')
      AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  ),
  CHECK (
    (registration_status = 'REJECTED' AND rejection_reason IS NOT NULL AND length(trim(rejection_reason)) > 0)
    OR (registration_status <> 'REJECTED' AND rejection_reason IS NULL)
  ),
  CHECK (
    (registration_status = 'CANCELLED' AND cancellation_reason IS NOT NULL AND length(trim(cancellation_reason)) > 0)
    OR (registration_status <> 'CANCELLED' AND cancellation_reason IS NULL)
  )
);

INSERT INTO user_registration_reviews_new (
 user_id, registration_method, registration_country_id, registration_status,
 reviewed_by, reviewed_at, rejection_reason, cancellation_reason, created_at, updated_at,
 admin_assisted_recovery_at, admin_assisted_recovery_by, admin_assisted_recovery_method,
 admin_assisted_recovery_reason, draft_expires_at, retention_started_at, draft_expired_at
)
SELECT user_id, 'LEGACY', NULL, registration_status,
 reviewed_by, reviewed_at, rejection_reason, cancellation_reason, created_at, updated_at,
 admin_assisted_recovery_at, admin_assisted_recovery_by, admin_assisted_recovery_method,
 admin_assisted_recovery_reason, draft_expires_at, retention_started_at, draft_expired_at
FROM user_registration_reviews;

DROP TABLE user_registration_reviews;
ALTER TABLE user_registration_reviews_new RENAME TO user_registration_reviews;

CREATE INDEX idx_registration_reviews_status
 ON user_registration_reviews(registration_status, created_at);
CREATE INDEX idx_registration_reviews_reviewer
 ON user_registration_reviews(reviewed_by, reviewed_at);
CREATE INDEX idx_registration_draft_expiry
 ON user_registration_reviews(draft_expires_at)
 WHERE draft_expires_at IS NOT NULL AND draft_expired_at IS NULL;

CREATE TRIGGER trg_registration_method_initial_status_guard
BEFORE INSERT ON user_registration_reviews
WHEN
  (NEW.registration_method='METHOD_A' AND (
    NEW.registration_status<>'AWAITING_EMAIL_VERIFICATION'
    OR NOT EXISTS (SELECT 1 FROM users u WHERE u.user_id=NEW.user_id
      AND u.account_status='DISABLED' AND u.email IS NULL)
  ))
  OR
  (NEW.registration_method='METHOD_B' AND (
    NEW.registration_status<>'AWAITING_ADMIN_VERIFICATION'
    OR NOT EXISTS (SELECT 1 FROM countries c WHERE c.country_id=NEW.registration_country_id
      AND c.country_status='ACTIVE')
    OR NOT EXISTS (SELECT 1 FROM users u WHERE u.user_id=NEW.user_id
      AND u.account_status='DISABLED' AND u.email IS NULL)
    OR NOT EXISTS (SELECT 1 FROM user_auth_identities i WHERE i.user_id=NEW.user_id
      AND i.identity_type='NATIONAL_ID' AND i.verification_status='PENDING'
      AND i.expires_at IS NOT NULL)
    OR NOT EXISTS (SELECT 1 FROM user_registration_identity_details d
      WHERE d.user_id=NEW.user_id AND d.identity_type='NATIONAL_ID'
      AND d.identity_status='UNVERIFIED')
    OR NOT EXISTS (SELECT 1 FROM user_credentials c
      WHERE c.user_id=NEW.user_id AND c.credential_type='PASSWORD'
      AND c.revoked_at IS NULL)
    OR (SELECT COUNT(*) FROM user_auth_identities i
      WHERE i.user_id=NEW.user_id AND i.identity_type='NATIONAL_ID')<>1
    OR (SELECT COUNT(*) FROM user_registration_identity_details d
      WHERE d.user_id=NEW.user_id AND d.identity_type='NATIONAL_ID')<>1
    OR EXISTS (SELECT 1 FROM user_auth_identities i
      WHERE i.user_id=NEW.user_id AND i.identity_type IN ('EMAIL','WHATSAPP'))
    OR EXISTS (SELECT 1 FROM user_registration_identity_details d
      WHERE d.user_id=NEW.user_id AND d.identity_type<>'NATIONAL_ID')
  ))
BEGIN
 SELECT RAISE(ABORT, 'New registration draft does not satisfy its method-specific initial state.');
END;

CREATE TRIGGER trg_registration_method_country_immutable
BEFORE UPDATE OF registration_method, registration_country_id ON user_registration_reviews
WHEN NEW.registration_method IS NOT OLD.registration_method
  OR NEW.registration_country_id IS NOT OLD.registration_country_id
BEGIN
 SELECT RAISE(ABORT, 'Registration method and registration country are immutable.');
END;

CREATE TRIGGER trg_method_b_account_disabled_until_approved
BEFORE UPDATE OF account_status ON users
WHEN NEW.account_status<>'DISABLED'
 AND EXISTS (
   SELECT 1 FROM user_registration_reviews r
   WHERE r.user_id=NEW.user_id AND r.registration_method='METHOD_B'
     AND r.registration_status<>'APPROVED'
 )
BEGIN
 SELECT RAISE(ABORT, 'Method B account must remain disabled until registration approval.');
END;

CREATE TRIGGER trg_registration_review_transition_guard
BEFORE UPDATE OF registration_status ON user_registration_reviews
WHEN NEW.registration_status <> OLD.registration_status
BEGIN
  SELECT CASE
    WHEN NOT (
      (OLD.registration_status = 'AWAITING_EMAIL_VERIFICATION'
        AND NEW.registration_status = 'PENDING_REVIEW'
        AND OLD.registration_method IN ('METHOD_A','LEGACY'))
      OR
      (OLD.registration_status = 'AWAITING_ADMIN_VERIFICATION'
        AND NEW.registration_status = 'PENDING_REVIEW'
        AND OLD.registration_method = 'METHOD_B')
      OR
      (OLD.registration_status = 'PENDING_REVIEW'
        AND NEW.registration_status IN ('APPROVED','REJECTED'))
      OR
      (OLD.registration_status = 'AWAITING_EMAIL_VERIFICATION'
        AND NEW.registration_status = 'CANCELLED')
      OR
      (OLD.registration_status = 'AWAITING_ADMIN_VERIFICATION'
        AND NEW.registration_status = 'CANCELLED'
        AND OLD.registration_method = 'METHOD_B')
    )
    THEN RAISE(ABORT, 'Invalid registration status transition.')
  END;

  SELECT CASE
    WHEN OLD.registration_status = 'AWAITING_EMAIL_VERIFICATION'
      AND NEW.registration_status = 'PENDING_REVIEW'
      AND OLD.registration_method IN ('METHOD_A','LEGACY')
      AND (
        NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL
        OR NEW.rejection_reason IS NOT NULL OR NEW.cancellation_reason IS NOT NULL
        OR NOT EXISTS (
          SELECT 1 FROM users u
          WHERE u.user_id=NEW.user_id AND u.account_status='DISABLED' AND u.email IS NOT NULL
        )
        OR NOT EXISTS (
          SELECT 1 FROM user_auth_identities i
          WHERE i.user_id=NEW.user_id AND i.identity_type='EMAIL' AND i.identity_scope='GLOBAL'
            AND i.verification_status='VERIFIED' AND i.verified_at IS NOT NULL AND i.expires_at IS NULL
        )
      )
    THEN RAISE(ABORT, 'Email verification must be completed before registration review.')
  END;

  SELECT CASE
    WHEN OLD.registration_status = 'AWAITING_ADMIN_VERIFICATION'
      AND NEW.registration_status = 'PENDING_REVIEW'
      AND OLD.registration_method = 'METHOD_B'
      AND (
        NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL
        OR NEW.rejection_reason IS NOT NULL OR NEW.cancellation_reason IS NOT NULL
        OR NOT EXISTS (
          SELECT 1 FROM users u
          WHERE u.user_id=NEW.user_id AND u.account_status='DISABLED'
            AND (u.email IS NULL OR length(trim(u.email))=0)
        )
        OR NOT EXISTS (
          SELECT 1 FROM user_auth_identities i
          WHERE i.user_id=NEW.user_id AND i.identity_type='NATIONAL_ID'
            AND i.verification_status='VERIFIED' AND i.verified_at IS NOT NULL
            AND i.verification_method='ADMIN_MANUAL' AND i.verified_by IS NOT NULL
            AND i.expires_at IS NULL
            AND EXISTS (
              SELECT 1 FROM user_registration_identity_details d
              WHERE d.user_id=NEW.user_id AND d.identity_type='NATIONAL_ID'
                AND d.identity_status='VERIFIED'
                AND d.identity_scope=i.identity_scope
                AND d.identity_hash=i.identity_hash
            )
            AND EXISTS (
              SELECT 1 FROM user_roles vr JOIN roles vrole ON vrole.role_id=vr.role_id
              WHERE vr.user_id=i.verified_by
                AND vrole.role_code IN ('ADMIN','SUPER_ADMIN')
            )
            AND (
              EXISTS (
                SELECT 1 FROM user_roles sr JOIN roles srole ON srole.role_id=sr.role_id
                WHERE sr.user_id=i.verified_by AND srole.role_code='SUPER_ADMIN'
              )
              OR EXISTS (
                SELECT 1 FROM user_country_assignments va
                WHERE va.user_id=i.verified_by
                  AND va.country_id=NEW.registration_country_id
                  AND va.assignment_status='ACTIVE'
              )
            )
        )
      )
    THEN RAISE(ABORT, 'National ID verification must be completed before registration review.')
  END;

  SELECT CASE
    WHEN NEW.registration_status IN ('APPROVED','REJECTED')
      AND (
        NEW.reviewed_by IS NULL OR NEW.reviewed_at IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM user_roles ur JOIN roles r ON r.role_id=ur.role_id
          WHERE ur.user_id=NEW.reviewed_by AND r.role_code IN ('ADMIN','SUPER_ADMIN')
        )
        OR NOT EXISTS (
          SELECT 1 FROM users u WHERE u.user_id=NEW.user_id AND u.account_status='DISABLED'
        )
        OR (NEW.registration_status='REJECTED' AND
          (NEW.rejection_reason IS NULL OR length(trim(NEW.rejection_reason))=0))
        OR (NEW.registration_status='APPROVED' AND NEW.rejection_reason IS NOT NULL)
      )
    THEN RAISE(ABORT, 'Invalid registration review decision.')
  END;

  SELECT CASE
    WHEN NEW.registration_status IN ('APPROVED','REJECTED')
      AND EXISTS (
        SELECT 1 FROM user_roles ur JOIN roles r ON r.role_id=ur.role_id
        WHERE ur.user_id=NEW.reviewed_by AND r.role_code='ADMIN'
      )
      AND NEW.registration_method IN ('METHOD_A','METHOD_B')
      AND NOT EXISTS (
        SELECT 1 FROM user_roles su JOIN roles sr ON sr.role_id=su.role_id
        WHERE su.user_id=NEW.reviewed_by AND sr.role_code='SUPER_ADMIN'
      )
      AND NOT EXISTS (
        SELECT 1 FROM user_country_assignments a
        WHERE a.user_id=NEW.reviewed_by
          AND a.country_id=NEW.registration_country_id
          AND a.assignment_status='ACTIVE'
      )
    THEN RAISE(ABORT, 'Country Admin is not assigned to this registration country.')
  END;

  SELECT CASE
    WHEN NEW.registration_status='CANCELLED'
      AND (
        NEW.reviewed_by IS NULL OR NEW.reviewed_at IS NULL
        OR NEW.cancellation_reason IS NULL OR length(trim(NEW.cancellation_reason))=0
        OR NOT EXISTS (
          SELECT 1 FROM user_roles ur JOIN roles r ON r.role_id=ur.role_id
          WHERE ur.user_id=NEW.reviewed_by AND r.role_code='SUPER_ADMIN'
        )
        OR NOT EXISTS (
          SELECT 1 FROM users u WHERE u.user_id=NEW.user_id AND u.account_status='DISABLED'
            AND (u.email IS NULL OR length(trim(u.email))=0)
        )
        OR EXISTS (
          SELECT 1 FROM auth_otp_requests o
          WHERE o.user_id=NEW.user_id AND o.consumed_at IS NULL AND o.invalidated_at IS NULL
        )
      )
    THEN RAISE(ABORT, 'Invalid registration cancellation.')
  END;

  SELECT CASE
    WHEN NEW.registration_status='CANCELLED'
      AND OLD.registration_method IN ('LEGACY','METHOD_A')
      AND (
        EXISTS (SELECT 1 FROM user_registration_identity_details d
          WHERE d.user_id=NEW.user_id AND d.identity_status IN ('UNVERIFIED','VERIFIED'))
        OR EXISTS (SELECT 1 FROM user_auth_identities i
          WHERE i.user_id=NEW.user_id AND i.verification_status IN ('PENDING','VERIFIED'))
        OR EXISTS (SELECT 1 FROM user_credentials c WHERE c.user_id=NEW.user_id)
      )
    THEN RAISE(ABORT, 'Method A/LEGACY cancellation prerequisites are not satisfied.')
  END;

  SELECT CASE
    WHEN NEW.registration_status='CANCELLED'
      AND OLD.registration_method='METHOD_B'
      AND (
        OLD.registration_status <> 'AWAITING_ADMIN_VERIFICATION'
        OR EXISTS (SELECT 1 FROM user_auth_identities i
          WHERE i.user_id=NEW.user_id AND i.verification_status IN ('PENDING','VERIFIED'))
        OR EXISTS (SELECT 1 FROM user_credentials c
          WHERE c.user_id=NEW.user_id AND c.revoked_at IS NULL)
        OR EXISTS (SELECT 1 FROM user_registration_identity_details d
          WHERE d.user_id=NEW.user_id
            AND (d.identity_type<>'NATIONAL_ID' OR d.identity_status<>'UNVERIFIED'))
      )
    THEN RAISE(ABORT, 'Method B cancellation prerequisites are not satisfied.')
  END;
END;

CREATE TRIGGER trg_registration_review_apply_account_status
AFTER UPDATE OF registration_status ON user_registration_reviews
WHEN OLD.registration_status='PENDING_REVIEW'
 AND NEW.registration_status IN ('APPROVED','REJECTED')
BEGIN
 UPDATE users SET account_status=CASE WHEN NEW.registration_status='APPROVED'
   THEN 'ACTIVE' ELSE 'DISABLED' END,
   updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
 WHERE user_id=NEW.user_id;
END;

CREATE TRIGGER trg_registration_review_audit
AFTER UPDATE OF registration_status ON user_registration_reviews
WHEN OLD.registration_status='PENDING_REVIEW'
 AND NEW.registration_status IN ('APPROVED','REJECTED')
BEGIN
 INSERT INTO audit_logs(audit_id,actor_user_id,action,entity_type,entity_id,before_json,after_json,reason,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.reviewed_by,
   CASE WHEN NEW.registration_status='APPROVED' THEN 'REGISTRATION_APPROVED' ELSE 'REGISTRATION_REJECTED' END,
   'USER_REGISTRATION',NEW.user_id,
   json_object('registration_status',OLD.registration_status,'account_status','DISABLED'),
   json_object('registration_status',NEW.registration_status,
     'account_status',CASE WHEN NEW.registration_status='APPROVED' THEN 'ACTIVE' ELSE 'DISABLED' END,
     'reviewed_by',NEW.reviewed_by,'reviewed_at',NEW.reviewed_at),
   CASE WHEN NEW.registration_status='REJECTED' THEN NEW.rejection_reason ELSE NULL END,
   strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;

CREATE TRIGGER trg_registration_cancellation_audit
AFTER UPDATE OF registration_status ON user_registration_reviews
WHEN OLD.registration_status IN ('AWAITING_EMAIL_VERIFICATION','AWAITING_ADMIN_VERIFICATION')
 AND NEW.registration_status='CANCELLED'
BEGIN
 INSERT INTO audit_logs(audit_id,actor_user_id,action,entity_type,entity_id,before_json,after_json,reason,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.reviewed_by,'REGISTRATION_CANCELLED','USER_REGISTRATION',NEW.user_id,
   json_object('registration_status',OLD.registration_status,'account_status','DISABLED'),
   json_object('registration_status',NEW.registration_status,'cancelled_by',NEW.reviewed_by,'cancelled_at',NEW.reviewed_at),
   NEW.cancellation_reason,NEW.reviewed_at);
END;

CREATE TRIGGER trg_registration_draft_expiry_audit
AFTER UPDATE OF draft_expired_at ON user_registration_reviews
WHEN OLD.draft_expired_at IS NULL AND NEW.draft_expired_at IS NOT NULL
 AND OLD.registration_status IN ('AWAITING_EMAIL_VERIFICATION','AWAITING_ADMIN_VERIFICATION')
 AND NEW.registration_status=OLD.registration_status
 AND OLD.draft_expires_at IS NOT NULL AND NEW.draft_expired_at>=OLD.draft_expires_at
BEGIN
 INSERT INTO audit_logs(audit_id,actor_user_id,action,entity_type,entity_id,before_json,after_json,reason,created_at)
 VALUES(lower(hex(randomblob(16))),NULL,'REGISTRATION_DRAFT_EXPIRED','USER_REGISTRATION',NEW.user_id,
   json_object('registration_status',OLD.registration_status,'draft_expires_at',OLD.draft_expires_at,'draft_expired_at',OLD.draft_expired_at),
   json_object('registration_status',NEW.registration_status,'draft_expires_at',NEW.draft_expires_at,'draft_expired_at',NEW.draft_expired_at),
   'Automatic registration draft expiry after configured retention period.',NEW.draft_expired_at);
END;


-- Restore the Method A registration OTP completion guard from 0005.
CREATE TRIGGER trg_registration_otp_completion_guard
BEFORE UPDATE OF consumed_at ON auth_otp_requests
WHEN OLD.consumed_at IS NULL
 AND NEW.consumed_at IS NOT NULL
 AND NEW.otp_purpose = 'REGISTER'
BEGIN
  SELECT CASE
    WHEN NOT (
      NEW.otp_purpose = 'REGISTER'
      AND NEW.destination_type = 'EMAIL'
      AND NEW.user_id IS NOT NULL
      AND NEW.identity_id IS NOT NULL
      AND NEW.invalidated_at IS NULL
      AND NEW.expires_at > NEW.consumed_at
      AND NEW.attempt_count < NEW.max_attempts
      AND EXISTS (
        SELECT 1 FROM user_auth_identities i
        WHERE i.identity_id=NEW.identity_id AND i.user_id=NEW.user_id
          AND i.identity_type='EMAIL' AND i.identity_scope='GLOBAL'
          AND i.verification_status='VERIFIED' AND i.verified_at IS NOT NULL
          AND i.expires_at IS NULL
      )
      AND EXISTS (
        SELECT 1 FROM users u
        WHERE u.user_id=NEW.user_id AND u.email IS NOT NULL
          AND u.account_status='DISABLED'
      )
      AND EXISTS (
        SELECT 1 FROM user_registration_reviews r
        WHERE r.user_id=NEW.user_id AND r.registration_status='PENDING_REVIEW'
          AND r.reviewed_by IS NULL AND r.reviewed_at IS NULL
      )
    )
    THEN RAISE(ABORT, 'Registration OTP completion state is incomplete.')
  END;
END;

-- Restore the Method A recovery-grant guard from 0025 unchanged.
CREATE TRIGGER trg_registration_recovery_grant_identity_guard
BEFORE UPDATE OF consumed_at ON registration_recovery_grants
WHEN OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (
      SELECT 1
      FROM registration_draft_email_claims c
      INNER JOIN user_auth_identities i
        ON i.identity_id=c.identity_id AND i.user_id=c.user_id
      INNER JOIN user_registration_reviews r
        ON r.user_id=c.user_id
      WHERE c.claim_id=NEW.claim_id
        AND c.user_id=NEW.user_id
        AND c.claim_status='ACTIVE'
        AND c.expires_at>NEW.consumed_at
        AND i.identity_type='EMAIL'
        AND i.identity_scope='GLOBAL'
        AND i.verification_status='PENDING'
        AND i.verified_at IS NULL
        AND i.expires_at IS NOT NULL
        AND i.expires_at>NEW.consumed_at
        AND r.registration_status='AWAITING_EMAIL_VERIFICATION'
        AND r.draft_expired_at IS NULL
        AND r.draft_expires_at>NEW.consumed_at
    )
    THEN RAISE(ABORT, 'The original email identity must be renewed before recovery grant consumption.')
  END;
END;

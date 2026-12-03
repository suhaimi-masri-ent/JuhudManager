
-- JuhudManager New Core
-- Migration 0019: Method A Registration Email OTP

CREATE TABLE IF NOT EXISTS registration_email_otp_challenges (
  challenge_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,
  claim_id TEXT NOT NULL,
  otp_digest TEXT NOT NULL CHECK (length(otp_digest) = 64),
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  resend_after TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0
    CHECK (attempt_count BETWEEN 0 AND 5),
  delivery_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (delivery_status IN ('PENDING', 'SENT', 'FAILED')),
  consumed_at TEXT,
  consumed_request_id TEXT,
  invalidated_at TEXT,
  invalidation_reason TEXT,

  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  FOREIGN KEY (claim_id)
    REFERENCES identity_claims(claim_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  CHECK (
    (consumed_at IS NULL AND consumed_request_id IS NULL)
    OR
    (consumed_at IS NOT NULL AND consumed_request_id IS NOT NULL)
  ),

  CHECK (
    (invalidated_at IS NULL AND invalidation_reason IS NULL)
    OR
    (invalidated_at IS NOT NULL AND invalidation_reason IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_registration_email_otp_active_case
  ON registration_email_otp_challenges(case_id)
  WHERE consumed_at IS NULL AND invalidated_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_registration_email_otp_expiry
  ON registration_email_otp_challenges(expires_at);

CREATE INDEX IF NOT EXISTS idx_registration_email_otp_claim
  ON registration_email_otp_challenges(claim_id, issued_at);

CREATE TABLE IF NOT EXISTS registration_email_otp_rate_limits (
  rate_limit_id TEXT PRIMARY KEY NOT NULL,
  scope_type TEXT NOT NULL
    CHECK (scope_type IN ('EMAIL', 'IP', 'CHALLENGE')),
  subject_hash TEXT NOT NULL CHECK (length(subject_hash) = 64),
  window_started_at TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1
    CHECK (request_count >= 1),
  updated_at TEXT NOT NULL,

  UNIQUE (scope_type, subject_hash)
);

CREATE INDEX IF NOT EXISTS idx_registration_email_otp_rate_updated
  ON registration_email_otp_rate_limits(updated_at);

CREATE TRIGGER IF NOT EXISTS trg_registration_email_otp_identity_immutable
BEFORE UPDATE OF
  challenge_id,
  case_id,
  claim_id,
  otp_digest,
  issued_at,
  expires_at,
  resend_after
ON registration_email_otp_challenges
BEGIN
  SELECT RAISE(ABORT, 'Registration OTP identity is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_registration_email_otp_no_delete
BEFORE DELETE ON registration_email_otp_challenges
BEGIN
  SELECT RAISE(ABORT, 'Registration OTP history cannot be deleted');
END;

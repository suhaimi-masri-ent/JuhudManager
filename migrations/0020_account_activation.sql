
-- JuhudManager New Core
-- Migration 0020: Self-Service Account Activation

CREATE TABLE IF NOT EXISTS account_activation_tokens (
  token_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,
  individual_id TEXT NOT NULL,
  claim_id TEXT NOT NULL,
  token_digest TEXT NOT NULL UNIQUE
    CHECK (length(token_digest) = 64),

  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  resend_after TEXT NOT NULL,

  delivery_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (delivery_status IN ('PENDING', 'SENT', 'FAILED')),

  attempt_count INTEGER NOT NULL DEFAULT 0
    CHECK (attempt_count BETWEEN 0 AND 5),  

  consumed_at TEXT,
  revoked_at TEXT,
  revocation_reason TEXT,

  created_at TEXT NOT NULL DEFAULT
    (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  FOREIGN KEY (individual_id)
    REFERENCES individuals(individual_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  FOREIGN KEY (claim_id)
    REFERENCES identity_claims(claim_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  CHECK (expires_at > issued_at),
  CHECK (resend_after >= issued_at),

  CHECK (
    (consumed_at IS NULL)
    OR (revoked_at IS NULL)
  ),

  CHECK (
    (revoked_at IS NULL AND revocation_reason IS NULL)
    OR
    (revoked_at IS NOT NULL
      AND revocation_reason IS NOT NULL
      AND length(trim(revocation_reason)) > 0)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS
  uq_account_activation_one_active_case
ON account_activation_tokens(case_id)
WHERE consumed_at IS NULL AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS
  idx_account_activation_expiry
ON account_activation_tokens(expires_at);

CREATE INDEX IF NOT EXISTS
  idx_account_activation_individual
ON account_activation_tokens(individual_id, issued_at);

CREATE TABLE IF NOT EXISTS account_activation_rate_limits (
  rate_limit_id TEXT PRIMARY KEY NOT NULL,

  scope_type TEXT NOT NULL
    CHECK (scope_type IN ('EMAIL', 'IP')),

  subject_hash TEXT NOT NULL
    CHECK (length(subject_hash) = 64),

  window_started_at TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1
    CHECK (request_count >= 1),

  updated_at TEXT NOT NULL,

  UNIQUE (scope_type, subject_hash)
);

CREATE INDEX IF NOT EXISTS
  idx_account_activation_rate_updated
ON account_activation_rate_limits(updated_at);

CREATE TRIGGER IF NOT EXISTS
  trg_account_activation_token_identity_immutable
BEFORE UPDATE OF
  token_id,
  case_id,
  individual_id,
  claim_id,
  token_digest,
  issued_at,
  expires_at,
  resend_after
ON account_activation_tokens
BEGIN
  SELECT RAISE(
    ABORT,
    'Account activation token identity is immutable'
  );
END;

CREATE TRIGGER IF NOT EXISTS
  trg_account_activation_token_no_delete
BEFORE DELETE ON account_activation_tokens
BEGIN
  SELECT RAISE(
    ABORT,
    'Account activation token history cannot be deleted'
  );
END;

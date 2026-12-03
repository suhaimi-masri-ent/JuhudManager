
-- JuhudManager New Core
-- Migration 0020: Self-Service Account Activation
--
-- The activation receipt is the transactional gate.
-- The application must consume the token and insert the receipt
-- in the same D1 batch as all account and relationship records.
-- Any failed statement must roll back the complete batch.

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

  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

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
    consumed_at IS NULL OR revoked_at IS NULL
  ),

  CHECK (
    (revoked_at IS NULL AND revocation_reason IS NULL)
    OR
    (
      revoked_at IS NOT NULL
      AND revocation_reason IS NOT NULL
      AND length(trim(revocation_reason)) > 0
    )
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
    CHECK (
      scope_type IN (
        'EMAIL',
        'REQUEST_IP',
        'CONFIRMATION_IP'
      )
    ),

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


-- A receipt represents one successful activation transaction.
-- Password hashes are stored here only within the transaction;
-- the receipt is retained as an immutable completion record.

CREATE TABLE IF NOT EXISTS account_activation_receipts (
  token_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL UNIQUE,
  case_id TEXT NOT NULL UNIQUE,
  individual_id TEXT NOT NULL,
  claim_id TEXT NOT NULL,

  password_hash TEXT NOT NULL
    CHECK (length(password_hash) BETWEEN 20 AND 1024),

  hash_algorithm TEXT NOT NULL
    CHECK (hash_algorithm IN ('ARGON2ID')),

  hash_parameters_json TEXT NOT NULL
    CHECK (json_valid(hash_parameters_json)),

  actor_id TEXT NOT NULL,
  request_id TEXT,

  created_at TEXT NOT NULL,

  FOREIGN KEY (token_id)
    REFERENCES account_activation_tokens(token_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  FOREIGN KEY (case_id, individual_id)
    REFERENCES registration_cases(case_id, individual_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  FOREIGN KEY (claim_id, individual_id)
    REFERENCES identity_claims(claim_id, individual_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS
  idx_account_activation_receipts_individual
ON account_activation_receipts(individual_id, created_at);


-- Receipt can only be inserted after a valid token has been
-- consumed in the same transaction and all eligibility checks pass.

CREATE TRIGGER IF NOT EXISTS
  trg_account_activation_receipt_eligibility
BEFORE INSERT ON account_activation_receipts
FOR EACH ROW
WHEN NOT EXISTS (
  SELECT 1
  FROM account_activation_tokens t
  JOIN registration_cases c
    ON c.case_id = t.case_id
   AND c.individual_id = t.individual_id
  JOIN registration_case_profiles p
    ON p.case_id = c.case_id
  JOIN individuals i
    ON i.individual_id = t.individual_id
  JOIN identity_claims ic
    ON ic.claim_id = t.claim_id
   AND ic.individual_id = t.individual_id
  WHERE t.token_id = NEW.token_id
    AND t.case_id = NEW.case_id
    AND t.individual_id = NEW.individual_id
    AND t.claim_id = NEW.claim_id
    AND t.consumed_at = NEW.created_at
    AND t.delivery_status = 'SENT'
    AND t.revoked_at IS NULL
    AND t.attempt_count BETWEEN 1 AND 5
    AND t.expires_at > NEW.created_at
    AND c.registration_status = 'APPROVED'
    AND p.workflow_stage = 'APPROVED'
    AND i.individual_status = 'ACTIVE'
    AND ic.claim_status = 'VERIFIED'
    AND ic.identity_type = 'LOGIN_EMAIL'
    AND ic.issuer_scope = 'GLOBAL'
    AND EXISTS (
      SELECT 1
      FROM case_identity_claims cic
      WHERE cic.case_id = c.case_id
        AND cic.claim_id = ic.claim_id
        AND cic.individual_id = i.individual_id
        AND cic.link_purpose = 'PRIMARY_IDENTITY'
        AND cic.link_status = 'ACTIVE'
    )
    AND EXISTS (
      SELECT 1
      FROM identity_verifications iv
      WHERE iv.claim_id = ic.claim_id
        AND iv.verification_status = 'SUCCESS'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM individual_account_links l
      WHERE l.individual_id = i.individual_id
        AND l.link_status = 'ACTIVE'
    )
)
BEGIN
  SELECT RAISE(
    ABORT,
    'Account activation receipt is not eligible'
  );
END;


CREATE TRIGGER IF NOT EXISTS
  trg_account_activation_receipt_no_update
BEFORE UPDATE ON account_activation_receipts
BEGIN
  SELECT RAISE(
    ABORT,
    'Account activation receipts are immutable'
  );
END;

CREATE TRIGGER IF NOT EXISTS
  trg_account_activation_receipt_no_delete
BEFORE DELETE ON account_activation_receipts
BEGIN
  SELECT RAISE(
    ABORT,
    'Account activation receipts cannot be deleted'
  );
END;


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


-- JuhudManager New Core
-- Migration 0026:
-- Secure applicant access credentials for Method B.
-- Only an HMAC digest is stored. Raw tokens are never persisted.

CREATE TABLE IF NOT EXISTS method_b_applicant_access_tokens (
  case_id TEXT PRIMARY KEY,
  token_digest TEXT NOT NULL UNIQUE,
  issued_at TEXT NOT NULL,
  revoked_at TEXT,
  revocation_reason TEXT,
  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS
  idx_method_b_applicant_access_tokens_active
ON method_b_applicant_access_tokens (
  case_id,
  revoked_at
);

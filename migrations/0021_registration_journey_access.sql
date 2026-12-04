
-- JuhudManager New Core
-- Migration 0021: Secure Applicant Registration Journey Access
--
-- This capability is separate from login sessions and account activation.
-- Only Method A applicants with a successfully verified global login email
-- may receive this pre-activation journey credential.

CREATE TABLE IF NOT EXISTS registration_journey_access_tokens (
  access_token_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,
  token_digest TEXT NOT NULL UNIQUE
    CHECK (length(token_digest) = 64),
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revocation_reason TEXT,

  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CHECK (expires_at > issued_at),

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

CREATE INDEX IF NOT EXISTS idx_registration_journey_access_case
  ON registration_journey_access_tokens(case_id, expires_at);

CREATE TRIGGER IF NOT EXISTS trg_registration_journey_access_eligibility
BEFORE INSERT ON registration_journey_access_tokens
FOR EACH ROW
WHEN NOT EXISTS (
  SELECT 1
  FROM registration_cases c
  JOIN registration_case_profiles p
    ON p.case_id = c.case_id
  JOIN case_identity_claims l
    ON l.case_id = c.case_id
   AND l.individual_id = c.individual_id
   AND l.link_purpose = 'PRIMARY_IDENTITY'
   AND l.link_status = 'ACTIVE'
  JOIN identity_claims ic
    ON ic.claim_id = l.claim_id
   AND ic.individual_id = c.individual_id
  WHERE c.case_id = NEW.case_id
    AND c.registration_status = 'SUBMITTED'
    AND p.registration_method = 'METHOD_A'
    AND p.workflow_stage = 'PENDING_REVIEW'
    AND ic.identity_type = 'LOGIN_EMAIL'
    AND ic.issuer_scope = 'GLOBAL'
    AND ic.claim_status = 'VERIFIED'
    AND EXISTS (
      SELECT 1
      FROM identity_verifications v
      WHERE v.claim_id = ic.claim_id
        AND v.verification_method = 'EMAIL_OTP'
        AND v.verification_status = 'SUCCESS'
    )
)
BEGIN
  SELECT RAISE(ABORT, 'Registration case is not eligible for journey access');
END;

CREATE TRIGGER IF NOT EXISTS trg_registration_journey_access_identity_immutable
BEFORE UPDATE OF
  access_token_id,
  case_id,
  token_digest,
  issued_at,
  expires_at
ON registration_journey_access_tokens
FOR EACH ROW
WHEN
  NEW.access_token_id <> OLD.access_token_id
  OR NEW.case_id <> OLD.case_id
  OR NEW.token_digest <> OLD.token_digest
  OR NEW.issued_at <> OLD.issued_at
  OR NEW.expires_at <> OLD.expires_at
BEGIN
  SELECT RAISE(ABORT, 'Journey access token identity is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_registration_journey_access_revoke_once
BEFORE UPDATE ON registration_journey_access_tokens
FOR EACH ROW
WHEN OLD.revoked_at IS NOT NULL
  OR NEW.revoked_at IS NULL
  OR NEW.revocation_reason IS NULL
BEGIN
  SELECT RAISE(ABORT, 'Journey access token can only be revoked once');
END;

CREATE TRIGGER IF NOT EXISTS trg_registration_journey_access_no_delete
BEFORE DELETE ON registration_journey_access_tokens
BEGIN
  SELECT RAISE(ABORT, 'Journey access token history cannot be deleted');
END;

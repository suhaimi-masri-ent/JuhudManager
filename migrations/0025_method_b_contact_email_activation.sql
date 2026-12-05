-- JuhudManager New Core
-- Migration 0025:
-- Allow verified Method B contact email for account activation.
-- Method A continues to require PRIMARY_IDENTITY.

DROP TRIGGER IF EXISTS
  trg_account_activation_receipt_eligibility;

CREATE TRIGGER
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
    AND t.attempt_count BETWEEN 0 AND 5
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
        AND cic.link_status = 'ACTIVE'
        AND (
          (
            p.registration_method = 'METHOD_A'
            AND cic.link_purpose = 'PRIMARY_IDENTITY'
          )
          OR
          (
            p.registration_method = 'METHOD_B'
            AND cic.link_purpose = 'CONTACT'
          )
        )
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

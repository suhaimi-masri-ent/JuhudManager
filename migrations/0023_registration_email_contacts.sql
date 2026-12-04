-- JuhudManager New Core
-- Migration 0023: Encrypted registration email contacts

CREATE TABLE registration_email_contacts (
  contact_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,
  claim_id TEXT NOT NULL,

  encryption_algorithm TEXT NOT NULL
    DEFAULT 'AES-256-GCM'
    CHECK (encryption_algorithm = 'AES-256-GCM'),

  key_version TEXT NOT NULL
    CHECK (key_version = 'V1'),

  nonce TEXT,
  ciphertext TEXT,

  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  purged_at TEXT,

  CHECK (
    (nonce IS NOT NULL AND ciphertext IS NOT NULL AND purged_at IS NULL)
    OR
    (nonce IS NULL AND ciphertext IS NULL AND purged_at IS NOT NULL)
  ),

  CHECK (nonce IS NULL OR length(nonce) = 16),
  CHECK (ciphertext IS NULL OR length(ciphertext) >= 22),

  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  FOREIGN KEY (claim_id)
    REFERENCES identity_claims(claim_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  UNIQUE (case_id, claim_id)
);

CREATE INDEX idx_registration_email_contacts_case
  ON registration_email_contacts(case_id);

CREATE TRIGGER trg_registration_email_contact_controlled_purge
BEFORE UPDATE ON registration_email_contacts
WHEN
  OLD.purged_at IS NOT NULL
  OR NEW.contact_id IS NOT OLD.contact_id
  OR NEW.case_id IS NOT OLD.case_id
  OR NEW.claim_id IS NOT OLD.claim_id
  OR NEW.encryption_algorithm IS NOT OLD.encryption_algorithm
  OR NEW.key_version IS NOT OLD.key_version
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.nonce IS NOT NULL
  OR NEW.ciphertext IS NOT NULL
  OR NEW.purged_at IS NULL
BEGIN
  SELECT RAISE(ABORT, 'Only one controlled email contact purge is allowed');
END;

CREATE TRIGGER trg_registration_email_contact_no_delete
BEFORE DELETE ON registration_email_contacts
BEGIN
  SELECT RAISE(ABORT, 'Registration email contact record cannot be deleted');
END;

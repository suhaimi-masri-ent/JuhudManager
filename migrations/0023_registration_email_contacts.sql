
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

  nonce TEXT NOT NULL
    CHECK (length(nonce) = 16),

  ciphertext TEXT NOT NULL
    CHECK (length(ciphertext) >= 22),

  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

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

CREATE TRIGGER trg_registration_email_contact_immutable
BEFORE UPDATE ON registration_email_contacts
BEGIN
  SELECT RAISE(ABORT, 'Registration email contact is immutable');
END;

CREATE TRIGGER trg_registration_email_contact_no_delete
BEFORE DELETE ON registration_email_contacts
BEGIN
  SELECT RAISE(ABORT, 'Registration email contact cannot be deleted');
END;

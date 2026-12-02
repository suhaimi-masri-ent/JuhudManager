
-- JuhudManager New Core
-- Migration 0005: Registration Case - Identity Claim Links
--
-- Links identity claims to registration cases without transferring
-- ownership of identity claims to User Accounts.
--
-- An Individual may have multiple Registration Cases.
-- A Registration Case may reference multiple Identity Claims.
-- Both records must belong to the same Individual.

-- Composite parent keys for ownership-safe foreign keys.

CREATE UNIQUE INDEX IF NOT EXISTS uq_registration_case_individual
  ON registration_cases(case_id, individual_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_identity_claim_individual
  ON identity_claims(claim_id, individual_id);

-- Current relationship snapshot.

CREATE TABLE IF NOT EXISTS case_identity_claims (
  link_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,
  claim_id TEXT NOT NULL,
  individual_id TEXT NOT NULL,

  link_purpose TEXT NOT NULL
    CHECK (link_purpose IN (
      'PRIMARY_IDENTITY',
      'SECONDARY_IDENTITY',
      'CONTACT',
      'REGISTRATION_EVIDENCE',
      'OTHER'
    )),

  link_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (link_status IN (
      'ACTIVE',
      'RELEASED',
      'SUPERSEDED'
    )),

  linked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  released_at TEXT,
  release_reason TEXT,

  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT uq_case_identity_link_reference
    UNIQUE (link_id, case_id),

  CONSTRAINT fk_case_identity_link_case_owner
    FOREIGN KEY (case_id, individual_id)
    REFERENCES registration_cases(case_id, individual_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CONSTRAINT fk_case_identity_link_claim_owner
    FOREIGN KEY (claim_id, individual_id)
    REFERENCES identity_claims(claim_id, individual_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CONSTRAINT chk_case_identity_link_release
    CHECK (
      (
        link_status = 'ACTIVE'
        AND released_at IS NULL
        AND release_reason IS NULL
      )
      OR
      (
        link_status IN ('RELEASED', 'SUPERSEDED')
        AND released_at IS NOT NULL
        AND release_reason IS NOT NULL
        AND length(trim(release_reason)) > 0
      )
    )
);

-- Prevent duplicate active links while preserving historical links.

CREATE UNIQUE INDEX IF NOT EXISTS uq_case_identity_active_link
  ON case_identity_claims(case_id, claim_id, link_purpose)
  WHERE link_status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_case_identity_links_case
  ON case_identity_claims(case_id, link_status, created_at);

CREATE INDEX IF NOT EXISTS idx_case_identity_links_claim
  ON case_identity_claims(claim_id, link_status, created_at);

CREATE INDEX IF NOT EXISTS idx_case_identity_links_individual
  ON case_identity_claims(individual_id, created_at);

-- Append-only link history.

CREATE TABLE IF NOT EXISTS case_identity_link_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  link_id TEXT NOT NULL,
  case_id TEXT NOT NULL,

  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'LINKED',
      'RELEASED',
      'SUPERSEDED',
      'RELINKED',
      'CORRECTED'
    )),

  from_status TEXT,
  to_status TEXT,

  actor_type TEXT NOT NULL
    CHECK (actor_type IN (
      'APPLICANT',
      'ADMIN',
      'SYSTEM',
      'SERVICE',
      'REGISTRY'
    )),

  actor_id TEXT NOT NULL,
  reason TEXT,
  event_data_json TEXT
    CHECK (
      event_data_json IS NULL
      OR json_valid(event_data_json)
    ),

  request_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT fk_case_identity_link_event
    FOREIGN KEY (link_id, case_id)
    REFERENCES case_identity_claims(link_id, case_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_case_identity_link_events_link
  ON case_identity_link_events(link_id, created_at);

CREATE INDEX IF NOT EXISTS idx_case_identity_link_events_case
  ON case_identity_link_events(case_id, created_at);

-- A claim must be usable before it can be linked to a case.
-- Disputed, released, expired and revoked claims are rejected.

CREATE TRIGGER IF NOT EXISTS trg_case_identity_link_claim_eligible
BEFORE INSERT ON case_identity_claims
FOR EACH ROW
WHEN NOT EXISTS (
  SELECT 1
  FROM identity_claims c
  WHERE c.claim_id = NEW.claim_id
    AND c.individual_id = NEW.individual_id
    AND (
      c.claim_status = 'VERIFIED'
      OR (
        c.claim_status = 'RESERVED'
        AND c.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'Identity claim is not eligible for case linking');
END;

-- Link identity and ownership fields are immutable.

CREATE TRIGGER IF NOT EXISTS trg_case_identity_link_reference_immutable
BEFORE UPDATE OF
  link_id,
  case_id,
  claim_id,
  individual_id,
  link_purpose
ON case_identity_claims
FOR EACH ROW
WHEN
  NEW.link_id <> OLD.link_id
  OR NEW.case_id <> OLD.case_id
  OR NEW.claim_id <> OLD.claim_id
  OR NEW.individual_id <> OLD.individual_id
  OR NEW.link_purpose <> OLD.link_purpose
BEGIN
  SELECT RAISE(ABORT, 'Case identity link reference is immutable');
END;

-- Released and superseded links are terminal.
-- A new relationship must create a new link record.

CREATE TRIGGER IF NOT EXISTS trg_case_identity_link_terminal
BEFORE UPDATE ON case_identity_claims
FOR EACH ROW
WHEN OLD.link_status IN ('RELEASED', 'SUPERSEDED')
BEGIN
  SELECT RAISE(ABORT, 'Released or superseded links cannot be modified');
END;

-- Historical records cannot be deleted.

CREATE TRIGGER IF NOT EXISTS trg_case_identity_links_no_delete
BEFORE DELETE ON case_identity_claims
BEGIN
  SELECT RAISE(ABORT, 'Case identity links cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_identity_link_events_no_update
BEFORE UPDATE ON case_identity_link_events
BEGIN
  SELECT RAISE(ABORT, 'Case identity link events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_identity_link_events_no_delete
BEFORE DELETE ON case_identity_link_events
BEGIN
  SELECT RAISE(ABORT, 'Case identity link events are append-only');
END;

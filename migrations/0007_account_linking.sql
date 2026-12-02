
-- JuhudManager New Core
-- Migration 0007: User Account Linking
--
-- Links User Accounts to Individuals and approved Registration Cases.
-- Linking is a relationship operation; it never changes account_status.
-- A DISABLED account remains DISABLED unless a separate authorized
-- account-lifecycle workflow explicitly changes its status.

-- ============================================================
-- 1. INDIVIDUAL - USER ACCOUNT LINKS
-- ============================================================

CREATE TABLE IF NOT EXISTS individual_account_links (
  link_id TEXT PRIMARY KEY NOT NULL,
  individual_id TEXT NOT NULL,
  user_id TEXT NOT NULL,

  link_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (link_status IN ('ACTIVE', 'RELEASED', 'SUPERSEDED')),

  linked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  released_at TEXT,
  release_reason TEXT,

  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT uq_individual_account_link_reference
    UNIQUE (link_id, individual_id, user_id),

  CONSTRAINT fk_individual_account_link_individual
    FOREIGN KEY (individual_id)
    REFERENCES individuals(individual_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  CONSTRAINT fk_individual_account_link_user
    FOREIGN KEY (user_id)
    REFERENCES user_accounts(user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  CONSTRAINT chk_individual_account_link_release
    CHECK (
      (link_status = 'ACTIVE'
        AND released_at IS NULL
        AND release_reason IS NULL)
      OR
      (link_status IN ('RELEASED', 'SUPERSEDED')
        AND released_at IS NOT NULL
        AND release_reason IS NOT NULL
        AND length(trim(release_reason)) > 0)
    )
);

-- One active account per Individual.
-- One active Individual per User Account.
-- Historical links remain preserved.

CREATE UNIQUE INDEX IF NOT EXISTS uq_individual_active_user_account
  ON individual_account_links(individual_id)
  WHERE link_status = 'ACTIVE';

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_account_active_individual
  ON individual_account_links(user_id)
  WHERE link_status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_individual_account_links_history
  ON individual_account_links(individual_id, created_at);

CREATE INDEX IF NOT EXISTS idx_user_account_links_history
  ON individual_account_links(user_id, created_at);


-- ============================================================
-- 2. ACCOUNT LINK EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS account_link_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  link_id TEXT NOT NULL,

  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'LINKED',
      'RELEASED',
      'SUPERSEDED',
      'CORRECTED'
    )),

  from_status TEXT,
  to_status TEXT,

  actor_type TEXT NOT NULL
    CHECK (actor_type IN (
      'APPLICANT',
      'ADMIN',
      'SYSTEM',
      'SERVICE'
    )),

  actor_id TEXT NOT NULL,
  reason TEXT,

  event_data_json TEXT
    CHECK (event_data_json IS NULL OR json_valid(event_data_json)),

  request_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT fk_account_link_event
    FOREIGN KEY (link_id)
    REFERENCES individual_account_links(link_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_account_link_events_history
  ON account_link_events(link_id, created_at);


CREATE UNIQUE INDEX IF NOT EXISTS uq_registration_case_owner_reference
  ON registration_cases(case_id, individual_id);



-- ============================================================
-- 3. REGISTRATION CASE - USER ACCOUNT LINKS
-- ============================================================

-- The Registration Case and account link must belong
-- to the same Individual.

CREATE TABLE IF NOT EXISTS case_account_links (
  case_account_link_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,
  individual_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  individual_account_link_id TEXT NOT NULL,

  link_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (link_status IN ('ACTIVE', 'RELEASED', 'SUPERSEDED')),

  linked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  released_at TEXT,
  release_reason TEXT,

  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT uq_case_account_link_reference
    UNIQUE (case_account_link_id, case_id),

  CONSTRAINT fk_case_account_link_case_owner
    FOREIGN KEY (case_id, individual_id)
    REFERENCES registration_cases(case_id, individual_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  CONSTRAINT fk_case_account_link_account_owner
    FOREIGN KEY (individual_account_link_id, individual_id, user_id)
    REFERENCES individual_account_links(link_id, individual_id, user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  CONSTRAINT chk_case_account_link_release
    CHECK (
      (link_status = 'ACTIVE'
        AND released_at IS NULL
        AND release_reason IS NULL)
      OR
      (link_status IN ('RELEASED', 'SUPERSEDED')
        AND released_at IS NOT NULL
        AND release_reason IS NOT NULL
        AND length(trim(release_reason)) > 0)
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_case_active_user_account_link
  ON case_account_links(case_id)
  WHERE link_status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_case_account_links_case
  ON case_account_links(case_id, link_status, created_at);

CREATE INDEX IF NOT EXISTS idx_case_account_links_user
  ON case_account_links(user_id, link_status, created_at);

CREATE INDEX IF NOT EXISTS idx_case_account_links_individual
  ON case_account_links(individual_id, created_at);


-- ============================================================
-- 4. CASE ACCOUNT LINK EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS case_account_link_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  case_account_link_id TEXT NOT NULL,
  case_id TEXT NOT NULL,

  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'LINKED',
      'RELEASED',
      'SUPERSEDED',
      'CORRECTED'
    )),

  from_status TEXT,
  to_status TEXT,

  actor_type TEXT NOT NULL
    CHECK (actor_type IN (
      'APPLICANT',
      'ADMIN',
      'SYSTEM',
      'SERVICE'
    )),

  actor_id TEXT NOT NULL,
  reason TEXT,

  event_data_json TEXT
    CHECK (event_data_json IS NULL OR json_valid(event_data_json)),

  request_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT fk_case_account_link_event
    FOREIGN KEY (case_account_link_id, case_id)
    REFERENCES case_account_links(case_account_link_id, case_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_case_account_link_events_link
  ON case_account_link_events(case_account_link_id, created_at);

CREATE INDEX IF NOT EXISTS idx_case_account_link_events_case
  ON case_account_link_events(case_id, created_at);


-- ============================================================
-- 5. LINK ELIGIBILITY AND INTEGRITY
-- ============================================================

-- Only an active, non-merged Individual may receive
-- a new active User Account link.
--
-- Account status is deliberately not changed.
-- A DISABLED account may be historically linked,
-- but remains DISABLED.

CREATE TRIGGER IF NOT EXISTS trg_individual_account_link_eligibility
BEFORE INSERT ON individual_account_links
FOR EACH ROW
WHEN NEW.link_status = 'ACTIVE'
 AND NOT EXISTS (
   SELECT 1
   FROM individuals i
   WHERE i.individual_id = NEW.individual_id
     AND i.individual_status = 'ACTIVE'
 )
BEGIN
  SELECT RAISE(ABORT, 'Individual is not eligible for account linking');
END;


-- A Registration Case can be linked to an account only
-- after approval.
--
-- Both links must belong to the same Individual.

CREATE TRIGGER IF NOT EXISTS trg_case_account_link_eligibility
BEFORE INSERT ON case_account_links
FOR EACH ROW
WHEN NEW.link_status = 'ACTIVE'
 AND NOT EXISTS (
   SELECT 1
   FROM registration_cases c
   JOIN individual_account_links l
     ON l.individual_id = c.individual_id
    AND l.user_id = NEW.user_id
    AND l.link_id = NEW.individual_account_link_id
   WHERE c.case_id = NEW.case_id
     AND c.individual_id = NEW.individual_id
     AND c.registration_status IN ('APPROVED', 'COMPLETED')
     AND l.link_status = 'ACTIVE'
 )
BEGIN
  SELECT RAISE(ABORT, 'Registration Case or User Account link is not eligible');
END;


-- Do not release an Individual - User Account link while
-- an active Registration Case still depends on it.
--
-- Release case links first.

CREATE TRIGGER IF NOT EXISTS trg_individual_account_link_release_guard
BEFORE UPDATE OF link_status ON individual_account_links
FOR EACH ROW
WHEN OLD.link_status = 'ACTIVE'
 AND NEW.link_status IN ('RELEASED', 'SUPERSEDED')
 AND EXISTS (
   SELECT 1
   FROM case_account_links c
   WHERE c.individual_account_link_id = OLD.link_id
     AND c.link_status = 'ACTIVE'
 )
BEGIN
  SELECT RAISE(ABORT, 'Active Registration Case links must be released first');
END;


-- Link references are immutable.
-- A corrected relationship must create a new record.

CREATE TRIGGER IF NOT EXISTS trg_individual_account_link_reference_immutable
BEFORE UPDATE OF link_id, individual_id, user_id
ON individual_account_links
FOR EACH ROW
WHEN NEW.link_id <> OLD.link_id
  OR NEW.individual_id <> OLD.individual_id
  OR NEW.user_id <> OLD.user_id
BEGIN
  SELECT RAISE(ABORT, 'Individual account link reference is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_account_link_reference_immutable
BEFORE UPDATE OF
  case_account_link_id,
  case_id,
  individual_id,
  user_id,
  individual_account_link_id
ON case_account_links
FOR EACH ROW
WHEN NEW.case_account_link_id <> OLD.case_account_link_id
  OR NEW.case_id <> OLD.case_id
  OR NEW.individual_id <> OLD.individual_id
  OR NEW.user_id <> OLD.user_id
  OR NEW.individual_account_link_id <> OLD.individual_account_link_id
BEGIN
  SELECT RAISE(ABORT, 'Registration Case account link reference is immutable');
END;


-- Released and superseded links are terminal.

CREATE TRIGGER IF NOT EXISTS trg_individual_account_link_terminal
BEFORE UPDATE ON individual_account_links
FOR EACH ROW
WHEN OLD.link_status IN ('RELEASED', 'SUPERSEDED')
BEGIN
  SELECT RAISE(ABORT, 'Released or superseded account links cannot be modified');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_account_link_terminal
BEFORE UPDATE ON case_account_links
FOR EACH ROW
WHEN OLD.link_status IN ('RELEASED', 'SUPERSEDED')
BEGIN
  SELECT RAISE(ABORT, 'Released or superseded case account links cannot be modified');
END;


-- Preserve all relationship records.

CREATE TRIGGER IF NOT EXISTS trg_individual_account_links_no_delete
BEFORE DELETE ON individual_account_links
BEGIN
  SELECT RAISE(ABORT, 'Individual account links cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_account_links_no_delete
BEFORE DELETE ON case_account_links
BEGIN
  SELECT RAISE(ABORT, 'Registration Case account links cannot be deleted');
END;


-- Event histories are append-only.

CREATE TRIGGER IF NOT EXISTS trg_account_link_events_no_update
BEFORE UPDATE ON account_link_events
BEGIN
  SELECT RAISE(ABORT, 'Account link events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_account_link_events_no_delete
BEFORE DELETE ON account_link_events
BEGIN
  SELECT RAISE(ABORT, 'Account link events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_account_link_events_no_update
BEFORE UPDATE ON case_account_link_events
BEGIN
  SELECT RAISE(ABORT, 'Case account link events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_account_link_events_no_delete
BEFORE DELETE ON case_account_link_events
BEGIN
  SELECT RAISE(ABORT, 'Case account link events are append-only');
END;


-- ============================================================
-- 6. ACTIVE LINK STATE PROTECTION
-- ============================================================

-- A Registration Case cannot leave an eligible status
-- while an active account link still depends on it.
-- Release the case account link first.

CREATE TRIGGER IF NOT EXISTS trg_registration_case_account_link_status_guard
BEFORE UPDATE OF registration_status ON registration_cases
FOR EACH ROW
WHEN OLD.registration_status IN ('APPROVED', 'COMPLETED')
 AND NEW.registration_status NOT IN ('APPROVED', 'COMPLETED')
 AND EXISTS (
   SELECT 1
   FROM case_account_links l
   WHERE l.case_id = OLD.case_id
     AND l.link_status = 'ACTIVE'
 )
BEGIN
  SELECT RAISE(ABORT, 'Release active case account links before changing registration status');
END;


-- An Individual with an active account link cannot be
-- merged or archived until the account link is released.

CREATE TRIGGER IF NOT EXISTS trg_individual_account_link_status_guard
BEFORE UPDATE OF individual_status ON individuals
FOR EACH ROW
WHEN OLD.individual_status = 'ACTIVE'
 AND NEW.individual_status IN ('MERGED', 'ARCHIVED')
 AND EXISTS (
   SELECT 1
   FROM individual_account_links l
   WHERE l.individual_id = OLD.individual_id
     AND l.link_status = 'ACTIVE'
 )
BEGIN
  SELECT RAISE(ABORT, 'Release active account links before merging or archiving Individual');
END;


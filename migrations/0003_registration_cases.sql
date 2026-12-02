
-- JuhudManager New Core
-- Migration 0003: Registration cases
--
-- Registration lifecycle is independent from Assistance, Appeal and Account
-- lifecycles. Appeal records do not overwrite the original case decision.

CREATE TABLE IF NOT EXISTS registration_cases (
  case_id TEXT PRIMARY KEY NOT NULL,
  individual_id TEXT NOT NULL,
  registration_status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (registration_status IN (
      'DRAFT', 'SUBMITTED', 'EMAIL_VERIFICATION_PENDING',
      'UNDER_REVIEW', 'PENDING_INFORMATION', 'APPROVED',
      'REJECTED', 'CANCELLED', 'COMPLETED', 'CLOSED'
    )),
  submitted_at TEXT,
  reviewed_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by TEXT NOT NULL DEFAULT 'system',
  updated_by TEXT NOT NULL DEFAULT 'system',
  FOREIGN KEY (individual_id)
    REFERENCES individuals(individual_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_registration_cases_individual
  ON registration_cases(individual_id, created_at);

CREATE INDEX IF NOT EXISTS idx_registration_cases_status
  ON registration_cases(registration_status, created_at);

CREATE TABLE IF NOT EXISTS case_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  actor_type TEXT NOT NULL
    CHECK (actor_type IN (
      'APPLICANT', 'ADMIN', 'APPEAL_REVIEWER', 'SYSTEM', 'SERVICE'
    )),
  actor_id TEXT NOT NULL,
  reason TEXT,
  event_data_json TEXT
    CHECK (event_data_json IS NULL OR json_valid(event_data_json)),
  request_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_case_events_case_created
  ON case_events(case_id, created_at);

CREATE TABLE IF NOT EXISTS case_submissions (
  submission_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,
  revision_number INTEGER NOT NULL CHECK (revision_number > 0),
  submitted_by TEXT NOT NULL,
  submission_data_json TEXT NOT NULL
    CHECK (json_valid(submission_data_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (case_id, revision_number),
  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_case_submissions_case_created
  ON case_submissions(case_id, created_at);

CREATE TABLE IF NOT EXISTS case_reviews (
  review_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,
  review_round INTEGER NOT NULL DEFAULT 1 CHECK (review_round > 0),
  review_outcome TEXT NOT NULL
    CHECK (review_outcome IN (
      'APPROVED', 'REQUEST_INFORMATION', 'REJECTED'
    )),
  reason TEXT,
  reviewed_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (
    review_outcome = 'APPROVED'
    OR (reason IS NOT NULL AND length(trim(reason)) > 0)
  ),
  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_case_reviews_case_created
  ON case_reviews(case_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_registration_cases_id_immutable
BEFORE UPDATE OF case_id ON registration_cases
WHEN NEW.case_id <> OLD.case_id
BEGIN
  SELECT RAISE(ABORT, 'case_id is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_registration_cases_no_delete
BEFORE DELETE ON registration_cases
BEGIN
  SELECT RAISE(ABORT, 'Registration Case records cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_events_no_update
BEFORE UPDATE ON case_events
BEGIN
  SELECT RAISE(ABORT, 'Case events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_events_no_delete
BEFORE DELETE ON case_events
BEGIN
  SELECT RAISE(ABORT, 'Case events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_submissions_no_update
BEFORE UPDATE ON case_submissions
BEGIN
  SELECT RAISE(ABORT, 'Case submissions are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_submissions_no_delete
BEFORE DELETE ON case_submissions
BEGIN
  SELECT RAISE(ABORT, 'Case submissions are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_reviews_no_update
BEFORE UPDATE ON case_reviews
BEGIN
  SELECT RAISE(ABORT, 'Case reviews are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_case_reviews_no_delete
BEFORE DELETE ON case_reviews
BEGIN
  SELECT RAISE(ABORT, 'Case reviews are append-only');
END;

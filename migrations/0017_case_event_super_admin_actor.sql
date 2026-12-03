-- JuhudManager New Core
-- Migration 0017: Allow SUPER_ADMIN in Registration Case events.
-- Existing case event history is preserved.

CREATE TABLE case_events_rebuild (
  event_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  actor_type TEXT NOT NULL
    CHECK (actor_type IN (
      'APPLICANT',
      'ADMIN',
      'SUPER_ADMIN',
      'APPEAL_REVIEWER',
      'SYSTEM',
      'SERVICE'
    )),
  actor_id TEXT NOT NULL,
  reason TEXT,
  event_data_json TEXT
    CHECK (event_data_json IS NULL OR json_valid(event_data_json)),
  request_id TEXT,
  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
);

INSERT INTO case_events_rebuild (
  event_id,
  case_id,
  event_type,
  from_status,
  to_status,
  actor_type,
  actor_id,
  reason,
  event_data_json,
  request_id,
  created_at
)
SELECT
  event_id,
  case_id,
  event_type,
  from_status,
  to_status,
  actor_type,
  actor_id,
  reason,
  event_data_json,
  request_id,
  created_at
FROM case_events;

DROP TABLE case_events;

ALTER TABLE case_events_rebuild RENAME TO case_events;

CREATE INDEX IF NOT EXISTS idx_case_events_case_created
  ON case_events(case_id, created_at);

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

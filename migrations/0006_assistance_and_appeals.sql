
-- JuhudManager New Core
-- Migration 0006: Assistance Cases and Appeals
--
-- Assistance and Appeal lifecycles are independent from the
-- original Registration Case lifecycle.
--
-- Assistance inactivity never deletes or changes the original case.
-- Appeals never overwrite the original rejection decision.
--
-- Default applicant information waiting period: 14 days.
-- Actual due dates and reminder schedules are calculated by the API.

-- ============================================================
-- 1. ASSISTANCE CASES
-- ============================================================

CREATE TABLE IF NOT EXISTS assistance_cases (
  assistance_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,

  assistance_status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (assistance_status IN (
      'OPEN',
      'WAITING_FOR_APPLICANT',
      'RESOLVED',
      'CLOSED_INACTIVE',
      'CLOSED',
      'CANCELLED'
    )),

  waiting_period_days INTEGER NOT NULL DEFAULT 14
    CHECK (waiting_period_days > 0),

  waiting_since TEXT,
  due_at TEXT,

  opened_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  closed_at TEXT,

  closure_reason TEXT,

  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,

  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT fk_assistance_case_registration
    FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CONSTRAINT chk_assistance_waiting_dates
    CHECK (
      (
        assistance_status = 'WAITING_FOR_APPLICANT'
        AND waiting_since IS NOT NULL
        AND due_at IS NOT NULL
        AND closed_at IS NULL
      )
      OR
      (
        assistance_status <> 'WAITING_FOR_APPLICANT'
        AND due_at IS NULL
        AND (
          assistance_status <> 'CLOSED_INACTIVE'
          OR closed_at IS NOT NULL
        )
      )
    ),

  CONSTRAINT chk_assistance_closure
    CHECK (
      (
        assistance_status IN (
          'OPEN',
          'WAITING_FOR_APPLICANT'
        )
        AND closed_at IS NULL
      )
      OR
      (
        assistance_status IN (
          'RESOLVED',
          'CLOSED_INACTIVE',
          'CLOSED',
          'CANCELLED'
        )
        AND closed_at IS NOT NULL
        AND closure_reason IS NOT NULL
        AND length(trim(closure_reason)) > 0
      )
    )
);

-- Only one active assistance case per registration case.

CREATE UNIQUE INDEX IF NOT EXISTS uq_assistance_active_case
  ON assistance_cases(case_id)
  WHERE assistance_status IN (
    'OPEN',
    'WAITING_FOR_APPLICANT'
  );

CREATE INDEX IF NOT EXISTS idx_assistance_status_due
  ON assistance_cases(assistance_status, due_at);

CREATE INDEX IF NOT EXISTS idx_assistance_case_history
  ON assistance_cases(case_id, created_at);


-- ============================================================
-- 2. ASSISTANCE CASE EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS assistance_case_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  assistance_id TEXT NOT NULL,

  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'OPENED',
      'INFORMATION_REQUESTED',
      'INFORMATION_SUBMITTED',
      'REMINDER_SCHEDULED',
      'REMINDER_SENT',
      'REMINDER_FAILED',
      'PERIOD_EXTENDED',
      'RESOLVED',
      'CLOSED_INACTIVE',
      'CLOSED',
      'CANCELLED'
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
    CHECK (
      event_data_json IS NULL
      OR json_valid(event_data_json)
    ),

  request_id TEXT,

  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT fk_assistance_event
    FOREIGN KEY (assistance_id)
    REFERENCES assistance_cases(assistance_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_assistance_events_history
  ON assistance_case_events(assistance_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_assistance_events_no_update
BEFORE UPDATE ON assistance_case_events
BEGIN
  SELECT RAISE(ABORT, 'Assistance events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_assistance_events_no_delete
BEFORE DELETE ON assistance_case_events
BEGIN
  SELECT RAISE(ABORT, 'Assistance events cannot be deleted');
END;


-- ============================================================
-- 3. ASSISTANCE PERIOD EXTENSIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS assistance_extensions (
  extension_id TEXT PRIMARY KEY NOT NULL,
  assistance_id TEXT NOT NULL,

  previous_due_at TEXT NOT NULL,
  new_due_at TEXT NOT NULL,

  extension_days INTEGER NOT NULL
    CHECK (extension_days > 0),

  reason TEXT NOT NULL
    CHECK (length(trim(reason)) > 0),

  extended_by TEXT NOT NULL,

  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT chk_assistance_extension_dates
    CHECK (new_due_at > previous_due_at),

  CONSTRAINT fk_assistance_extension
    FOREIGN KEY (assistance_id)
    REFERENCES assistance_cases(assistance_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_assistance_extensions_history
  ON assistance_extensions(assistance_id, created_at);

-- An extension can only be recorded while the assistance case
-- is waiting for applicant information.
-- The supplied previous due date must match the current snapshot.

CREATE TRIGGER IF NOT EXISTS trg_assistance_extension_eligibility
BEFORE INSERT ON assistance_extensions
FOR EACH ROW
WHEN NOT EXISTS (
  SELECT 1
  FROM assistance_cases a
  WHERE a.assistance_id = NEW.assistance_id
    AND a.assistance_status = 'WAITING_FOR_APPLICANT'
    AND a.due_at = NEW.previous_due_at
)
BEGIN
  SELECT RAISE(ABORT, 'Assistance case is not eligible for extension');
END;

CREATE TRIGGER IF NOT EXISTS trg_assistance_extensions_no_update
BEFORE UPDATE ON assistance_extensions
BEGIN
  SELECT RAISE(ABORT, 'Assistance extensions are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_assistance_extensions_no_delete
BEFORE DELETE ON assistance_extensions
BEGIN
  SELECT RAISE(ABORT, 'Assistance extensions cannot be deleted');
END;


-- ============================================================
-- 4. ASSISTANCE REMINDER SCHEDULE
-- ============================================================

CREATE TABLE IF NOT EXISTS assistance_reminders (
  reminder_id TEXT PRIMARY KEY NOT NULL,
  assistance_id TEXT NOT NULL,

  reminder_type TEXT NOT NULL
    CHECK (reminder_type IN (
      'BEFORE_DUE',
      'DUE_TODAY',
      'OVERDUE'
    )),

  scheduled_for TEXT NOT NULL,

  delivery_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (delivery_status IN (
      'PENDING',
      'SENT',
      'FAILED',
      'CANCELLED'
    )),

  attempt_count INTEGER NOT NULL DEFAULT 0
    CHECK (attempt_count >= 0),

  sent_at TEXT,
  last_error TEXT,

  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT chk_assistance_reminder_sent
    CHECK (
      (
        delivery_status = 'SENT'
        AND sent_at IS NOT NULL
      )
      OR
      (
        delivery_status <> 'SENT'
        AND sent_at IS NULL
      )
    ),

  CONSTRAINT fk_assistance_reminder
    FOREIGN KEY (assistance_id)
    REFERENCES assistance_cases(assistance_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CONSTRAINT uq_assistance_reminder_schedule
    UNIQUE (assistance_id, reminder_type, scheduled_for)
);

CREATE INDEX IF NOT EXISTS idx_assistance_reminders_pending
  ON assistance_reminders(delivery_status, scheduled_for);

CREATE TRIGGER IF NOT EXISTS trg_assistance_reminders_no_delete
BEFORE DELETE ON assistance_reminders
BEGIN
  SELECT RAISE(ABORT, 'Assistance reminder records cannot be deleted');
END;


-- ============================================================
-- 5. APPEALS
-- ============================================================

CREATE TABLE IF NOT EXISTS registration_appeals (
  appeal_id TEXT PRIMARY KEY NOT NULL,
  case_id TEXT NOT NULL,

  appeal_status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (appeal_status IN (
      'SUBMITTED',
      'UNDER_REVIEW',
      'UPHELD',
      'OVERTURNED',
      'WITHDRAWN',
      'CLOSED'
    )),

  appeal_reason TEXT NOT NULL
    CHECK (length(trim(appeal_reason)) > 0),

  submitted_by TEXT NOT NULL,
  submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  reviewed_by TEXT,
  reviewed_at TEXT,

  decision_reason TEXT,

  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT chk_appeal_decision
    CHECK (
      (
        appeal_status IN ('UPHELD', 'OVERTURNED')
        AND reviewed_by IS NOT NULL
        AND reviewed_at IS NOT NULL
        AND decision_reason IS NOT NULL
        AND length(trim(decision_reason)) > 0
      )
      OR
      (
        appeal_status NOT IN ('UPHELD', 'OVERTURNED')
      )
    ),

  CONSTRAINT fk_appeal_registration_case
    FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

-- Only one appeal awaiting a decision per registration case.
-- Previous completed appeals remain in history.

CREATE UNIQUE INDEX IF NOT EXISTS uq_appeal_active_case
  ON registration_appeals(case_id)
  WHERE appeal_status IN (
    'SUBMITTED',
    'UNDER_REVIEW'
  );

CREATE INDEX IF NOT EXISTS idx_appeals_case_history
  ON registration_appeals(case_id, created_at);

CREATE INDEX IF NOT EXISTS idx_appeals_status
  ON registration_appeals(appeal_status, submitted_at);

-- Appeals can only be created against a rejected registration case.

CREATE TRIGGER IF NOT EXISTS trg_appeal_requires_rejected_case
BEFORE INSERT ON registration_appeals
FOR EACH ROW
WHEN NOT EXISTS (
  SELECT 1
  FROM registration_cases c
  WHERE c.case_id = NEW.case_id
    AND c.registration_status = 'REJECTED'
)
BEGIN
  SELECT RAISE(ABORT, 'Appeal requires a rejected Registration Case');
END;

CREATE TRIGGER IF NOT EXISTS trg_appeals_reference_immutable
BEFORE UPDATE OF appeal_id, case_id ON registration_appeals
FOR EACH ROW
WHEN
  NEW.appeal_id <> OLD.appeal_id
  OR NEW.case_id <> OLD.case_id
BEGIN
  SELECT RAISE(ABORT, 'Appeal reference is immutable');
END;

CREATE TRIGGER IF NOT EXISTS trg_appeals_no_delete
BEFORE DELETE ON registration_appeals
BEGIN
  SELECT RAISE(ABORT, 'Appeal records cannot be deleted');
END;


-- ============================================================
-- 6. APPEAL EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS appeal_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  appeal_id TEXT NOT NULL,

  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'SUBMITTED',
      'REVIEW_STARTED',
      'UPHELD',
      'OVERTURNED',
      'WITHDRAWN',
      'CLOSED'
    )),

  from_status TEXT,
  to_status TEXT,

  actor_type TEXT NOT NULL
    CHECK (actor_type IN (
      'APPLICANT',
      'ADMIN',
      'APPEAL_REVIEWER',
      'SYSTEM',
      'SERVICE'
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

  CONSTRAINT fk_appeal_event
    FOREIGN KEY (appeal_id)
    REFERENCES registration_appeals(appeal_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_appeal_events_history
  ON appeal_events(appeal_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_appeal_events_no_update
BEFORE UPDATE ON appeal_events
BEGIN
  SELECT RAISE(ABORT, 'Appeal events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_appeal_events_no_delete
BEFORE DELETE ON appeal_events
BEGIN
  SELECT RAISE(ABORT, 'Appeal events cannot be deleted');
END;



-- ============================================================
-- 7. TERMINAL RECORD PROTECTION
-- ============================================================

-- Closed Assistance Cases cannot be reopened or modified.
-- A new assistance process must create a new record.

CREATE TRIGGER IF NOT EXISTS trg_assistance_terminal
BEFORE UPDATE ON assistance_cases
FOR EACH ROW
WHEN OLD.assistance_status IN (
  'RESOLVED',
  'CLOSED_INACTIVE',
  'CLOSED',
  'CANCELLED'
)
BEGIN
  SELECT RAISE(ABORT, 'Closed Assistance Cases cannot be modified');
END;

-- Completed or withdrawn appeals are terminal.
-- A new appeal, if permitted by policy, must create a new record.

CREATE TRIGGER IF NOT EXISTS trg_appeals_terminal
BEFORE UPDATE ON registration_appeals
FOR EACH ROW
WHEN OLD.appeal_status IN (
  'UPHELD',
  'OVERTURNED',
  'WITHDRAWN',
  'CLOSED'
)
BEGIN
  SELECT RAISE(ABORT, 'Completed Appeals cannot be modified');
END;




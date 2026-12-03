-- JuhudManager New Core
-- Migration 0018: Registration decision notification outbox
-- Notifications are queued transactionally; delivery is a separate process.

CREATE TABLE registration_notification_outbox (
  notification_id TEXT PRIMARY KEY NOT NULL,
  review_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  individual_id TEXT NOT NULL,

  notification_type TEXT NOT NULL
    CHECK (notification_type IN (
      'REGISTRATION_APPROVED',
      'REGISTRATION_REJECTED'
    )),

  template_key TEXT NOT NULL,

  payload_json TEXT NOT NULL
    CHECK (json_valid(payload_json)),

  delivery_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (delivery_status IN (
      'PENDING',
      'PROCESSING',
      'SENT',
      'FAILED',
      'CANCELLED'
    )),

  attempt_count INTEGER NOT NULL DEFAULT 0
    CHECK (attempt_count >= 0),

  last_error TEXT,
  sent_at TEXT,

  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  updated_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  FOREIGN KEY (review_id)
    REFERENCES case_reviews(review_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  FOREIGN KEY (case_id)
    REFERENCES registration_cases(case_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  FOREIGN KEY (individual_id)
    REFERENCES individuals(individual_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,

  CHECK (
    (delivery_status = 'SENT' AND sent_at IS NOT NULL)
    OR
    (delivery_status <> 'SENT' AND sent_at IS NULL)
  ),

  UNIQUE (review_id, notification_type)
);

CREATE INDEX idx_registration_notification_pending
  ON registration_notification_outbox(delivery_status, created_at);

CREATE INDEX idx_registration_notification_individual
  ON registration_notification_outbox(individual_id, created_at);

CREATE TRIGGER trg_registration_notification_identity_immutable
BEFORE UPDATE OF
  notification_id,
  review_id,
  case_id,
  individual_id,
  notification_type,
  template_key,
  payload_json,
  created_at
ON registration_notification_outbox
BEGIN
  SELECT RAISE(ABORT, 'Registration notification identity is immutable');
END;

CREATE TRIGGER trg_registration_notification_no_delete
BEFORE DELETE ON registration_notification_outbox
BEGIN
  SELECT RAISE(ABORT, 'Registration notification records cannot be deleted');
END;

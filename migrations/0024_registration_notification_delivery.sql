
-- JuhudManager New Core
-- Migration 0024: Registration notification delivery leases and retries

ALTER TABLE registration_notification_outbox
ADD COLUMN lease_token TEXT;

ALTER TABLE registration_notification_outbox
ADD COLUMN lease_expires_at TEXT;

ALTER TABLE registration_notification_outbox
ADD COLUMN next_attempt_at TEXT;

CREATE INDEX idx_registration_notification_delivery_due
ON registration_notification_outbox (
  delivery_status,
  next_attempt_at,
  lease_expires_at,
  created_at
);

CREATE TRIGGER trg_registration_notification_delivery_state
BEFORE UPDATE ON registration_notification_outbox
WHEN
  NEW.attempt_count > 5
  OR (
    NEW.delivery_status = 'PROCESSING'
    AND (
      NEW.lease_token IS NULL
      OR NEW.lease_expires_at IS NULL
    )
  )
  OR (
    NEW.delivery_status <> 'PROCESSING'
    AND (
      NEW.lease_token IS NOT NULL
      OR NEW.lease_expires_at IS NOT NULL
    )
  )
  OR (
    NEW.delivery_status = 'SENT'
    AND (
      NEW.sent_at IS NULL
      OR NEW.next_attempt_at IS NOT NULL
    )
  )
  OR (
    NEW.delivery_status <> 'SENT'
    AND NEW.sent_at IS NOT NULL
  )
BEGIN
  SELECT RAISE(ABORT, 'Invalid registration notification delivery state');
END;

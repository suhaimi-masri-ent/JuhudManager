
-- JuhudManager New Core
-- Migration 0008: Audit and Idempotency
--
-- Audit records are append-only.
-- Idempotency prevents duplicate execution of retried requests.
-- Sensitive values, credentials and raw identity documents
-- must never be written into audit payloads or stored responses.

-- ============================================================
-- 1. AUDIT EVENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS audit_events (
  audit_event_id TEXT PRIMARY KEY NOT NULL,

  event_category TEXT NOT NULL
    CHECK (event_category IN (
      'AUTHENTICATION',
      'AUTHORIZATION',
      'REGISTRATION',
      'IDENTITY',
      'ACCOUNT',
      'ASSISTANCE',
      'APPEAL',
      'ADMINISTRATION',
      'SECURITY',
      'SYSTEM'
    )),

  action TEXT NOT NULL,

  outcome TEXT NOT NULL
    CHECK (outcome IN (
      'SUCCESS',
      'DENIED',
      'FAILED'
    )),

  actor_type TEXT NOT NULL
    CHECK (actor_type IN (
      'APPLICANT',
      'ADMIN',
      'SUPER_ADMIN',
      'SYSTEM',
      'SERVICE',
      'ANONYMOUS'
    )),

  actor_id TEXT,

  entity_type TEXT,
  entity_id TEXT,

  request_id TEXT,
  correlation_id TEXT,

  reason TEXT,

  event_data_json TEXT
    CHECK (
      event_data_json IS NULL
      OR json_valid(event_data_json)
    ),

  source_ip_hash TEXT,
  user_agent_hash TEXT,

  occurred_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CHECK (
    actor_type = 'ANONYMOUS'
    OR actor_id IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_audit_events_occurred
  ON audit_events(occurred_at);

CREATE INDEX IF NOT EXISTS idx_audit_events_actor
  ON audit_events(actor_type, actor_id, occurred_at);

CREATE INDEX IF NOT EXISTS idx_audit_events_entity
  ON audit_events(entity_type, entity_id, occurred_at);

CREATE INDEX IF NOT EXISTS idx_audit_events_category_action
  ON audit_events(event_category, action, occurred_at);

CREATE INDEX IF NOT EXISTS idx_audit_events_request
  ON audit_events(request_id)
  WHERE request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_events_correlation
  ON audit_events(correlation_id)
  WHERE correlation_id IS NOT NULL;


-- Audit records cannot be changed or deleted.

CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_update
BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'Audit events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_delete
BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'Audit events are append-only');
END;


-- ============================================================
-- 2. IDEMPOTENCY RECORDS
-- ============================================================

CREATE TABLE IF NOT EXISTS idempotency_records (
  idempotency_id TEXT PRIMARY KEY NOT NULL,

  scope_type TEXT NOT NULL
    CHECK (scope_type IN (
      'USER',
      'ANONYMOUS',
      'SERVICE'
    )),

  scope_id TEXT NOT NULL,

  operation TEXT NOT NULL,

  -- Store only a cryptographic hash of the supplied key.
  -- Never store the raw Idempotency-Key value.

  key_hash TEXT NOT NULL,

  -- Hash of the normalized request payload.
  -- Reusing a key with a different request must be rejected.

  request_hash TEXT NOT NULL,

  execution_status TEXT NOT NULL DEFAULT 'PROCESSING'
    CHECK (execution_status IN (
      'PROCESSING',
      'COMPLETED',
      'FAILED'
    )),

  response_status INTEGER,
  response_body_json TEXT
    CHECK (
      response_body_json IS NULL
      OR json_valid(response_body_json)
    ),

  response_headers_json TEXT
    CHECK (
      response_headers_json IS NULL
      OR json_valid(response_headers_json)
    ),

  started_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  lease_expires_at TEXT,

  -- Changes whenever an expired lease is reclaimed.
  -- Finalization must match the current lease token.
  lease_token TEXT NOT NULL,

  completed_at TEXT,

  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  updated_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),

  CONSTRAINT uq_idempotency_scope_operation_key
    UNIQUE (scope_type, scope_id, operation, key_hash),


  CONSTRAINT chk_idempotency_response
    CHECK (
      (
        execution_status = 'PROCESSING'
        AND response_status IS NULL
        AND response_body_json IS NULL
        AND completed_at IS NULL
      )
      OR
      (
        execution_status IN ('COMPLETED', 'FAILED')
        AND response_status IS NOT NULL
        AND response_status BETWEEN 100 AND 599
        AND response_body_json IS NOT NULL
        AND completed_at IS NOT NULL
      )
    ),


  CONSTRAINT chk_idempotency_lease
    CHECK (
      execution_status <> 'PROCESSING'
      OR lease_expires_at IS NOT NULL
    )
);

CREATE INDEX IF NOT EXISTS idx_idempotency_status_lease
  ON idempotency_records(execution_status, lease_expires_at);

CREATE INDEX IF NOT EXISTS idx_idempotency_created
  ON idempotency_records(created_at);

CREATE INDEX IF NOT EXISTS idx_idempotency_scope
  ON idempotency_records(scope_type, scope_id, operation);


-- ============================================================
-- 3. IDEMPOTENCY RECORD INTEGRITY
-- ============================================================

-- The identity and request fingerprint of an idempotency
-- record cannot be changed after creation.

CREATE TRIGGER IF NOT EXISTS trg_idempotency_identity_immutable
BEFORE UPDATE OF
  idempotency_id,
  scope_type,
  scope_id,
  operation,
  key_hash,
  request_hash,
  started_at,
  created_at
ON idempotency_records
FOR EACH ROW
WHEN NEW.idempotency_id <> OLD.idempotency_id
  OR NEW.scope_type <> OLD.scope_type
  OR NEW.scope_id <> OLD.scope_id
  OR NEW.operation <> OLD.operation
  OR NEW.key_hash <> OLD.key_hash
  OR NEW.request_hash <> OLD.request_hash
  OR NEW.started_at <> OLD.started_at
  OR NEW.created_at <> OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'Idempotency identity is immutable');
END;


-- Only PROCESSING records may transition to a terminal state.
-- Completed or failed records cannot be replay-modified.

CREATE TRIGGER IF NOT EXISTS trg_idempotency_terminal
BEFORE UPDATE ON idempotency_records
FOR EACH ROW
WHEN OLD.execution_status IN ('COMPLETED', 'FAILED')
BEGIN
  SELECT RAISE(ABORT, 'Terminal idempotency records cannot be modified');
END;


-- Only allow PROCESSING to transition to COMPLETED or FAILED.
-- PROCESSING may remain PROCESSING for lease renewal.

CREATE TRIGGER IF NOT EXISTS trg_idempotency_status_transition
BEFORE UPDATE OF execution_status ON idempotency_records
FOR EACH ROW
WHEN NEW.execution_status <> OLD.execution_status
 AND NOT (
   OLD.execution_status = 'PROCESSING'
   AND NEW.execution_status IN ('COMPLETED', 'FAILED')
 )
BEGIN
  SELECT RAISE(ABORT, 'Invalid idempotency status transition');
END;


-- Idempotency records are retained as execution history.

CREATE TRIGGER IF NOT EXISTS trg_idempotency_no_delete
BEFORE DELETE ON idempotency_records
BEGIN
  SELECT RAISE(ABORT, 'Idempotency records cannot be deleted');
END;

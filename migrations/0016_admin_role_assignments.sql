-- JuhudManager New Core
-- Migration 0016: Admin role assignments and one-time owner bootstrap

CREATE TABLE IF NOT EXISTS admin_role_assignments (
  assignment_id TEXT PRIMARY KEY NOT NULL,

  user_id TEXT NOT NULL,

  role_code TEXT NOT NULL
    CHECK (role_code IN ('SUPER_ADMIN', 'ADMIN')),

  scope_type TEXT NOT NULL
    CHECK (scope_type IN ('GLOBAL', 'COUNTRY')),

  country_code TEXT,

  assignment_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (assignment_status IN ('ACTIVE', 'REVOKED')),

  granted_by TEXT NOT NULL,
  granted_at TEXT NOT NULL,

  revoked_by TEXT,
  revoked_at TEXT,

  reason TEXT,

  FOREIGN KEY (user_id)
    REFERENCES user_accounts(user_id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,

  CHECK (
    (
      role_code = 'SUPER_ADMIN'
      AND scope_type = 'GLOBAL'
      AND country_code IS NULL
    )
    OR
    (
      role_code = 'ADMIN'
      AND scope_type = 'COUNTRY'
      AND country_code GLOB '[A-Z][A-Z]'
    )
  ),

  CHECK (
    (
      assignment_status = 'ACTIVE'
      AND revoked_by IS NULL
      AND revoked_at IS NULL
    )
    OR
    (
      assignment_status = 'REVOKED'
      AND revoked_by IS NOT NULL
      AND revoked_at IS NOT NULL
    )
  ),

  CHECK (
    reason IS NULL OR length(trim(reason)) > 0
  )
);

CREATE INDEX IF NOT EXISTS idx_admin_roles_user_status
  ON admin_role_assignments(user_id, assignment_status);

CREATE INDEX IF NOT EXISTS idx_admin_roles_scope
  ON admin_role_assignments(role_code, scope_type, country_code)
  WHERE assignment_status = 'ACTIVE';

CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_roles_active_assignment
  ON admin_role_assignments(
    user_id,
    role_code,
    scope_type,
    ifnull(country_code, '')
  )
  WHERE assignment_status = 'ACTIVE';


-- Assignment identity and original grant details cannot be changed.

CREATE TRIGGER IF NOT EXISTS trg_admin_roles_identity_immutable
BEFORE UPDATE OF
  assignment_id,
  user_id,
  role_code,
  scope_type,
  country_code,
  granted_by,
  granted_at,
  reason
ON admin_role_assignments
FOR EACH ROW
WHEN NEW.assignment_id <> OLD.assignment_id
  OR NEW.user_id <> OLD.user_id
  OR NEW.role_code <> OLD.role_code
  OR NEW.scope_type <> OLD.scope_type
  OR NEW.country_code IS NOT OLD.country_code
  OR NEW.granted_by <> OLD.granted_by
  OR NEW.granted_at <> OLD.granted_at
  OR NEW.reason IS NOT OLD.reason
BEGIN
  SELECT RAISE(ABORT, 'Admin role assignment identity is immutable');
END;


-- An active assignment may only be revoked.
-- A revoked assignment can never be reactivated.

CREATE TRIGGER IF NOT EXISTS trg_admin_roles_valid_transition
BEFORE UPDATE OF assignment_status ON admin_role_assignments
FOR EACH ROW
WHEN NEW.assignment_status <> OLD.assignment_status
 AND NOT (
   OLD.assignment_status = 'ACTIVE'
   AND NEW.assignment_status = 'REVOKED'
 )
BEGIN
  SELECT RAISE(ABORT, 'Invalid Admin role assignment transition');
END;

CREATE TRIGGER IF NOT EXISTS trg_admin_roles_no_reactivation
BEFORE UPDATE ON admin_role_assignments
FOR EACH ROW
WHEN OLD.assignment_status = 'REVOKED'
BEGIN
  SELECT RAISE(ABORT, 'Revoked Admin role assignments are terminal');
END;

CREATE TRIGGER IF NOT EXISTS trg_admin_roles_no_delete
BEFORE DELETE ON admin_role_assignments
BEGIN
  SELECT RAISE(ABORT, 'Admin role assignment history cannot be deleted');
END;


-- One-time initial owner bootstrap state.
-- The singleton row is created as AVAILABLE by this migration.

CREATE TABLE IF NOT EXISTS super_admin_bootstrap_state (
  singleton_id INTEGER PRIMARY KEY NOT NULL
    CHECK (singleton_id = 1),

  bootstrap_status TEXT NOT NULL DEFAULT 'AVAILABLE'
    CHECK (bootstrap_status IN ('AVAILABLE', 'COMPLETED')),

  bootstrap_user_id TEXT,

  attempt_id TEXT,

  completed_at TEXT,

  CHECK (
    (
      bootstrap_status = 'AVAILABLE'
      AND bootstrap_user_id IS NULL
      AND attempt_id IS NULL
      AND completed_at IS NULL
    )
    OR
    (
      bootstrap_status = 'COMPLETED'
      AND bootstrap_user_id IS NOT NULL
      AND attempt_id IS NOT NULL
      AND completed_at IS NOT NULL
    )
  )
);

INSERT OR IGNORE INTO super_admin_bootstrap_state (
  singleton_id,
  bootstrap_status
)
VALUES (1, 'AVAILABLE');


CREATE TRIGGER IF NOT EXISTS trg_super_admin_bootstrap_terminal
BEFORE UPDATE ON super_admin_bootstrap_state
FOR EACH ROW
WHEN OLD.bootstrap_status = 'COMPLETED'
BEGIN
  SELECT RAISE(ABORT, 'Super Admin bootstrap is permanently completed');
END;

CREATE TRIGGER IF NOT EXISTS trg_super_admin_bootstrap_no_delete
BEFORE DELETE ON super_admin_bootstrap_state
BEGIN
  SELECT RAISE(ABORT, 'Super Admin bootstrap state cannot be deleted');
END;

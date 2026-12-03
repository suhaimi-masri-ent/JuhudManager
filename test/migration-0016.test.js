import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migration002 = readFileSync(
  new URL("../migrations/0002_core_entities.sql", import.meta.url),
  "utf8"
);

const migration008 = readFileSync(
  new URL("../migrations/0008_audit_and_idempotency.sql", import.meta.url),
  "utf8"
);

const migration016 = readFileSync(
  new URL("../migrations/0016_admin_role_assignments.sql", import.meta.url),
  "utf8"
);

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(migration002);
  db.exec(migration008);
  db.exec(migration016);
  return db;
}

function addUser(db, userId) {
  db.prepare(`
    INSERT INTO user_accounts (
      user_id,
      account_status,
      created_by,
      updated_by
    )
    VALUES (?, 'ACTIVE', 'test', 'test')
  `).run(userId);
}

function addRole(db, {
  assignmentId = "assignment-1",
  userId = "user-1",
  role = "ADMIN",
  scope = "COUNTRY",
  country = "MY"
} = {}) {
  db.prepare(`
    INSERT INTO admin_role_assignments (
      assignment_id,
      user_id,
      role_code,
      scope_type,
      country_code,
      assignment_status,
      granted_by,
      granted_at
    )
    VALUES (?, ?, ?, ?, ?, 'ACTIVE', 'test', '2026-12-03T00:00:00.000Z')
  `).run(assignmentId, userId, role, scope, country);
}

test("Migration 0016 creates role and bootstrap tables", () => {
  const db = createDatabase();

  try {
    const tables = db.prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name IN (
          'admin_role_assignments',
          'super_admin_bootstrap_state'
        )
    `).all();

    assert.equal(tables.length, 2);
  } finally {
    db.close();
  }
});

test("Bootstrap state begins AVAILABLE exactly once", () => {
  const db = createDatabase();

  try {
    const state = db.prepare(`
      SELECT *
      FROM super_admin_bootstrap_state
      WHERE singleton_id = 1
    `).get();

    assert.equal(state.bootstrap_status, "AVAILABLE");
    assert.equal(state.bootstrap_user_id, null);
    assert.equal(state.attempt_id, null);
    assert.equal(state.completed_at, null);

    const count = db.prepare(`
      SELECT COUNT(*) AS total
      FROM super_admin_bootstrap_state
    `).get();

    assert.equal(count.total, 1);
  } finally {
    db.close();
  }
});

test("SUPER_ADMIN requires GLOBAL scope and no country", () => {
  const db = createDatabase();

  try {
    addUser(db, "owner-1");

    assert.doesNotThrow(() => {
      addRole(db, {
        userId: "owner-1",
        role: "SUPER_ADMIN",
        scope: "GLOBAL",
        country: null
      });
    });

    assert.throws(() => {
      addRole(db, {
        assignmentId: "invalid-1",
        userId: "owner-1",
        role: "SUPER_ADMIN",
        scope: "COUNTRY",
        country: "MY"
      });
    }, /CHECK constraint failed/);
  } finally {
    db.close();
  }
});

test("ADMIN requires a two-letter country scope", () => {
  const db = createDatabase();

  try {
    addUser(db, "admin-1");

    assert.doesNotThrow(() => {
      addRole(db, {
        userId: "admin-1",
        role: "ADMIN",
        scope: "COUNTRY",
        country: "MY"
      });
    });

    assert.throws(() => {
      addRole(db, {
        assignmentId: "invalid-2",
        userId: "admin-1",
        role: "ADMIN",
        scope: "COUNTRY",
        country: null
      });
    }, /CHECK constraint failed/);
  } finally {
    db.close();
  }
});

test("A user cannot have duplicate active assignments for the same scope", () => {
  const db = createDatabase();

  try {
    addUser(db, "admin-duplicate");
    addRole(db, {
      userId: "admin-duplicate"
    });

    assert.throws(() => {
      addRole(db, {
        assignmentId: "assignment-duplicate",
        userId: "admin-duplicate"
      });
    }, /UNIQUE constraint failed/);
  } finally {
    db.close();
  }
});

test("Different country assignments can coexist for the same user", () => {
  const db = createDatabase();

  try {
    addUser(db, "admin-multiple");

    addRole(db, {
      assignmentId: "assignment-my",
      userId: "admin-multiple",
      country: "MY"
    });

    assert.doesNotThrow(() => {
      addRole(db, {
        assignmentId: "assignment-sg",
        userId: "admin-multiple",
        country: "SG"
      });
    });
  } finally {
    db.close();
  }
});

test("A revoked role assignment cannot be reactivated", () => {
  const db = createDatabase();

  try {
    addUser(db, "admin-revoked");
    addRole(db, {
      userId: "admin-revoked"
    });

    db.prepare(`
      UPDATE admin_role_assignments
      SET
        assignment_status = 'REVOKED',
        revoked_by = 'super-admin-1',
        revoked_at = '2026-12-03T01:00:00.000Z'
      WHERE assignment_id = 'assignment-1'
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE admin_role_assignments
        SET
          assignment_status = 'ACTIVE',
          revoked_by = NULL,
          revoked_at = NULL
        WHERE assignment_id = 'assignment-1'
      `).run();
    }, /terminal/);
  } finally {
    db.close();
  }
});

test("Role assignment history cannot be deleted", () => {
  const db = createDatabase();

  try {
    addUser(db, "admin-retain");
    addRole(db, {
      userId: "admin-retain"
    });

    assert.throws(() => {
      db.prepare(`
        DELETE FROM admin_role_assignments
        WHERE assignment_id = 'assignment-1'
      `).run();
    }, /cannot be deleted/);
  } finally {
    db.close();
  }
});

test("Completed bootstrap state cannot be changed or deleted", () => {
  const db = createDatabase();

  try {
    db.prepare(`
      UPDATE super_admin_bootstrap_state
      SET
        bootstrap_status = 'COMPLETED',
        bootstrap_user_id = 'owner-1',
        attempt_id = 'attempt-1',
        completed_at = '2026-12-03T00:00:00.000Z'
      WHERE singleton_id = 1
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE super_admin_bootstrap_state
        SET bootstrap_user_id = 'owner-2'
        WHERE singleton_id = 1
      `).run();
    }, /permanently completed/);

    assert.throws(() => {
      db.prepare(`
        DELETE FROM super_admin_bootstrap_state
        WHERE singleton_id = 1
      `).run();
    }, /cannot be deleted/);
  } finally {
    db.close();
  }
});

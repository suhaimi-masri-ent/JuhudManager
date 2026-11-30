
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

const route = await readFile(
  new URL(
    "../src/routes/admin-registration-cancellation.js",
    import.meta.url
  ),
  "utf8"
);

const migration = await readFile(
  new URL(
    "../migrations/0032_registration_cancellation_protection.sql",
    import.meta.url
  ),
  "utf8"
);

test("cancellation endpoint exposes eligibility and cancellation routes", () => {
  assert.match(
    route,
    /export async function handleAdminRegistrationCancellationRequest/
  );

  assert.match(
    route,
    /cancellation-eligibility/
  );

  assert.match(
    route,
    /\/cancel/
  );

  assert.match(
    route,
    /request\.method === "GET"/
  );

  assert.match(
    route,
    /request\.method === "POST"/
  );

  assert.match(
    route,
    /requireSuperAdminRole/
  );
});

test("cancellation records session events before revoking sessions and updating status", () => {
  const eventPosition = route.indexOf(
    "INSERT INTO auth_events"
  );

  const revokePosition = route.indexOf(
    "UPDATE user_sessions"
  );

  const cancelPosition = route.indexOf(
    "SET\n         registration_status = 'CANCELLED'"
  );

  assert.notEqual(eventPosition, -1);
  assert.notEqual(revokePosition, -1);
  assert.notEqual(cancelPosition, -1);

  assert.ok(eventPosition < revokePosition);
  assert.ok(revokePosition < cancelPosition);

  assert.match(route, /'SESSION_REVOKED'/);
  assert.match(route, /'REGISTRATION_CANCELLED'/);
  assert.match(route, /'SECURITY_ACTION'/);
});

test("Method A and Method B cancellation preserve their different identity rules", () => {
  assert.match(
    route,
    /const isMethodB = method === "METHOD_B"/
  );

  assert.match(
    route,
    /method === "METHOD_A" \|\| method === "LEGACY"/
  );

  assert.match(
    route,
    /claim_status = 'RELEASED'/
  );

  assert.match(
    route,
    /identity_status = 'REVOKED'/
  );

  assert.match(
    route,
    /credential_type = 'PASSWORD'/
  );

  assert.match(
    route,
    /const methodBCredentialIndex = isMethodB\s*\?\s*4\s*:\s*null/
  );

  assert.match(
    route,
    /const identityIndex = isMethodB\s*\?\s*3\s*:\s*5/
  );

  assert.match(
    route,
    /identitiesRevoked: isMethodB\s*\?\s*0/
  );
});

test("cancellation requires a disabled account with no email and no active sessions", () => {
  assert.match(
    route,
    /u\.account_status = 'DISABLED'/
  );

  assert.match(
    route,
    /length\(trim\(u\.email\)\) = 0/
  );

  assert.match(
    route,
    /NOT EXISTS \(\s*SELECT 1\s*FROM user_sessions s\s*WHERE s\.user_id = \?4\s*AND s\.revoked_at IS NULL/
  );

  assert.match(
    route,
    /reviewChanges !== 1/
  );
});

function createDatabase() {
  const db = new DatabaseSync(":memory:");

  db.exec(`
    CREATE TABLE user_registration_reviews (
      user_id TEXT PRIMARY KEY,
      registration_status TEXT NOT NULL
    );

    CREATE TABLE super_admin_bootstrap_state (
      user_id TEXT PRIMARY KEY
    );

    CREATE TABLE roles (
      role_id TEXT PRIMARY KEY,
      role_code TEXT NOT NULL
    );

    CREATE TABLE user_roles (
      user_id TEXT NOT NULL,
      role_id TEXT NOT NULL
    );

    CREATE TABLE user_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      revoked_at TEXT,
      revocation_reason TEXT
    );
  `);

  db.exec(migration);

  return db;
}

function insertDraft(db, userId) {
  db.prepare(`
    INSERT INTO user_registration_reviews (
      user_id,
      registration_status
    )
    VALUES (?, 'AWAITING_EMAIL_VERIFICATION')
  `).run(userId);
}

function cancelDraft(db, userId) {
  db.prepare(`
    UPDATE user_registration_reviews
    SET registration_status = 'CANCELLED'
    WHERE user_id = ?
  `).run(userId);
}

test("migration blocks cancellation of the protected bootstrap owner", () => {
  const db = createDatabase();

  try {
    insertDraft(db, "bootstrap-owner");

    db.prepare(`
      INSERT INTO super_admin_bootstrap_state (user_id)
      VALUES ('bootstrap-owner')
    `).run();

    assert.throws(
      () => cancelDraft(db, "bootstrap-owner"),
      /protected bootstrap owner cannot be cancelled/i
    );

    assert.equal(
      db.prepare(`
        SELECT registration_status
        FROM user_registration_reviews
        WHERE user_id = 'bootstrap-owner'
      `).get().registration_status,
      "AWAITING_EMAIL_VERIFICATION"
    );
  } finally {
    db.close();
  }
});

test("migration blocks cancellation of every SUPER_ADMIN account", () => {
  const db = createDatabase();

  try {
    insertDraft(db, "super-admin");

    db.exec(`
      INSERT INTO roles (role_id, role_code)
      VALUES ('role-super', 'SUPER_ADMIN');

      INSERT INTO user_roles (user_id, role_id)
      VALUES ('super-admin', 'role-super');
    `);

    assert.throws(
      () => cancelDraft(db, "super-admin"),
      /SUPER_ADMIN account cannot be cancelled/i
    );

    assert.equal(
      db.prepare(`
        SELECT registration_status
        FROM user_registration_reviews
        WHERE user_id = 'super-admin'
      `).get().registration_status,
      "AWAITING_EMAIL_VERIFICATION"
    );
  } finally {
    db.close();
  }
});

test("migration blocks cancellation until all active sessions are revoked", () => {
  const db = createDatabase();

  try {
    insertDraft(db, "ordinary-user");

    db.prepare(`
      INSERT INTO user_sessions (
        session_id,
        user_id
      )
      VALUES ('session-1', 'ordinary-user')
    `).run();

    assert.throws(
      () => cancelDraft(db, "ordinary-user"),
      /All active sessions must be revoked/i
    );

    db.prepare(`
      UPDATE user_sessions
      SET
        revoked_at = '2026-11-30T12:00:00.000Z',
        revocation_reason = 'SECURITY_ACTION'
      WHERE session_id = 'session-1'
    `).run();

    assert.doesNotThrow(
      () => cancelDraft(db, "ordinary-user")
    );

    assert.equal(
      db.prepare(`
        SELECT registration_status
        FROM user_registration_reviews
        WHERE user_id = 'ordinary-user'
      `).get().registration_status,
      "CANCELLED"
    );
  } finally {
    db.close();
  }
});

test("migration permits cancellation of an eligible ordinary draft without sessions", () => {
  const db = createDatabase();

  try {
    insertDraft(db, "eligible-user");

    assert.doesNotThrow(
      () => cancelDraft(db, "eligible-user")
    );

    assert.equal(
      db.prepare(`
        SELECT registration_status
        FROM user_registration_reviews
        WHERE user_id = 'eligible-user'
      `).get().registration_status,
      "CANCELLED"
    );
  } finally {
    db.close();
  }
});
